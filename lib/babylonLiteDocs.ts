import { execSync } from "child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "fs";
import { basename, join, posix, relative, resolve } from "path";

import matter from "gray-matter";

import { IDocumentationPageProps, IMenuItem } from "./content.interfaces";
import { docsFlavors } from "./docsFlavors";
import { MarkdownMetadata } from "./interfaces";
import { parseMarkdownFrontmatter } from "./markdown/frontmatter";
import { ContentGraph, ContentGraphExampleReference, ContentGraphPage, ContentGraphRouteParams } from "./contentGraph/types";

const babylonLiteGitHubRepo = "BabylonJS/Babylon-Lite";
const babylonLiteRepositoryUrl = "https://github.com/BabylonJS/Babylon-Lite";
const babylonLiteApiUrl = `https://api.github.com/repos/${babylonLiteGitHubRepo}`;
const babylonLiteTempDirectory = join(process.cwd(), ".temp", "babylon-lite");
const babylonLiteTempRepoDirectory = join(babylonLiteTempDirectory, "repo");
const babylonLiteDocsRelativeRoot = join("docs", "lite");
const babylonLiteTypeDocTempDirectory = join(process.cwd(), ".temp", "lite", "typedoc");
const babylonLiteTypeDocSearchDirectory = join(process.cwd(), "public", "api-search", "lite-typedoc");
const babylonLitePublicDirectory = join(process.cwd(), "public", "lite");
const localBabylonLiteRepositoryCandidates = ["../Babylon-Lite", "../babylon-lite"];

let cachedRepositoryPath: Promise<string | undefined> | undefined;
let cachedContentGraph: Promise<ContentGraph | undefined> | undefined;

const routeFromId = (id: string[]) => `/${id.join("/")}`;

const titleAcronyms: Record<string, string> = {
    "2d": "2D",
    "3d": "3D",
    api: "API",
    hdr: "HDR",
    pbr: "PBR",
};

const titleFromSlug = (slug: string) => slug
    .replace(/^\d+-/, "")
    .split("-")
    .filter(Boolean)
    .map((part) => titleAcronyms[part.toLowerCase()] ?? part[0].toUpperCase() + part.slice(1))
    .join(" ");

const getMarkdownFiles = (directory: string, files: string[] = []): string[] => {
    if (!existsSync(directory)) {
        return files;
    }

    for (const entry of readdirSync(directory).sort()) {
        const fullPath = join(directory, entry);
        if (statSync(fullPath).isDirectory()) {
            getMarkdownFiles(fullPath, files);
        } else if (entry.endsWith(".md")) {
            files.push(fullPath);
        }
    }

    return files;
};

const copyStaticFiles = (sourceDirectory: string, targetDirectory: string) => {
    if (!existsSync(sourceDirectory)) {
        return;
    }

    for (const entry of readdirSync(sourceDirectory).sort()) {
        const sourcePath = join(sourceDirectory, entry);
        const targetPath = join(targetDirectory, entry);
        if (statSync(sourcePath).isDirectory()) {
            copyStaticFiles(sourcePath, targetPath);
        } else if (!entry.endsWith(".md")) {
            mkdirSync(targetDirectory, { recursive: true });
            copyFileSync(sourcePath, targetPath);
        }
    }
};

const idsFromRelativeFile = (relativeFile: string) => relativeFile.replace(/\.md$/, "").split("/");

const getLandingRelativeFile = (relativeFiles: string[]) => relativeFiles.find((relativeFile) => !relativeFile.includes("/")) ?? relativeFiles[0];

const withLandingRelativeFileFirst = (relativeFiles: string[]) => {
    const landingRelativeFile = getLandingRelativeFile(relativeFiles);
    return landingRelativeFile ? [landingRelativeFile, ...relativeFiles.filter((relativeFile) => relativeFile !== landingRelativeFile)] : relativeFiles;
};

const routeIdFromRelativeFile = (relativeFile: string, landingRelativeFile?: string) => {
    if (relativeFile === landingRelativeFile) {
        return ["lite"];
    }

    const ids = idsFromRelativeFile(relativeFile);
    return ["lite", ...ids];
};

const relativeFileFromIds = (ids: string[]) => `${ids.join("/")}.md`;

const getTitleFromContent = (content: string, fallback: string) => {
    const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return heading || fallback;
};

const escapeMdxJsxOutsideCodeBlocks = (content: string) => {
    let inFence = false;
    return content
        .split("\n")
        .map((line) => {
            if (line.trimStart().startsWith("```")) {
                inFence = !inFence;
                return line;
            }
            if (inFence) {
                return line;
            }

            // Avoid escaping inlined code examples.
            const escapedLine = line.split("`").map((text, index) => index % 2 ? text : text.replace(/</g, "&lt;").replace(/>/g, "&gt;")).join("`");

            // Unescape blockquotes.
            return escapedLine.replace(/^(\s*)&gt;/, "$1>");
        })
        .join("\n");
};

const readJson = (filePath: string) => JSON.parse(readFileSync(filePath, "utf-8")) as Record<string, unknown>;

// The Babylon Lite markdown sources use GitHub-native relative links that include the
// `.md` extension (so they resolve correctly when the files are browsed directly on
// GitHub). The docs website routes lite pages without the extension (e.g.
// `/lite/architecture/11-scene-hierarchy-parenting`), so we rewrite the relative links
// to absolute site routes at build time. This is done deterministically from the source
// file path rather than relying on browser relative-URL resolution (the site uses
// `trailingSlash: true`, which would otherwise resolve `./foo` against the wrong base).
const babylonLiteAssetLinkPattern = /\.(png|jpe?g|gif|svg|webp|avif|mp4|webm|json|glb|gltf)$/i;

const rewriteBabylonLiteRelativeLinkTarget = (target: string, relativeFile: string, landingContentPath: string): string | undefined => {
    // Leave external, absolute, anchor-only and protocol links untouched.
    if (/^(https?:|mailto:|tel:|#|\/)/i.test(target)) {
        return undefined;
    }

    const splitIndex = target.search(/[#?]/);
    const pathPart = splitIndex === -1 ? target : target.slice(0, splitIndex);
    const suffix = splitIndex === -1 ? "" : target.slice(splitIndex);
    if (!pathPart) {
        return undefined;
    }

    const isMarkdown = /\.md$/i.test(pathPart);
    const isAsset = babylonLiteAssetLinkPattern.test(pathPart);
    if (!isMarkdown && !isAsset) {
        return undefined;
    }

    const baseDir = posix.dirname(relativeFile.replace(/\\/g, "/"));
    const resolved = posix.normalize(posix.join(baseDir, pathPart));
    // A link that escapes the docs/lite root is not a lite route; leave it as-is.
    if (resolved === ".." || resolved.startsWith("../")) {
        return undefined;
    }

    if (isMarkdown) {
        const contentPath = resolved.replace(/\.md$/i, "");
        const route = contentPath === landingContentPath ? "/lite" : `/lite/${contentPath}`;
        return `${route}${suffix}`;
    }

    return `/lite/${resolved}${suffix}`;
};

const rewriteBabylonLiteRelativeLinks = (content: string, relativeFile: string, landingRelativeFile: string): string => {
    const landingContentPath = landingRelativeFile.replace(/\.md$/i, "");
    let inFence = false;
    return content
        .split("\n")
        .map((line) => {
            if (line.trimStart().startsWith("```")) {
                inFence = !inFence;
                return line;
            }
            if (inFence) {
                return line;
            }
            return line.replace(/\]\(([^)]+)\)/g, (match, rawTarget: string) => {
                const rewritten = rewriteBabylonLiteRelativeLinkTarget(rawTarget.trim(), relativeFile, landingContentPath);
                return rewritten ? `](${rewritten})` : match;
            });
        })
        .join("\n");
};

const hasBabylonLiteDocs = (repositoryPath: string) => existsSync(join(repositoryPath, babylonLiteDocsRelativeRoot));

const getLocalBabylonLiteRepositoryPath = () => {
    // Resolving local sibling checkouts (e.g. "../Babylon-Lite") is a development
    // convenience only. During a production `next build`, Turbopack statically
    // analyses `resolve(candidate)` below, treats the relative literals as a
    // file-tracing pattern, and — because they escape the project root — matches
    // the entire project (22k+ files). That bloated trace is what triggers the
    // hard "Encountered unexpected file in NFT list" error. Gating on NODE_ENV
    // lets Next dead-code-eliminate this branch (and the resolve() calls) in
    // production, where the repository is cloned into .temp (a statically-scoped
    // process.cwd() path) instead.
    if (process.env.NODE_ENV === "production") {
        return undefined;
    }
    return localBabylonLiteRepositoryCandidates
        .map((candidate) => resolve(candidate))
        .find(hasBabylonLiteDocs);
};

export const isBabylonLiteRepositoryPublic = async () => {
    try {
        const response = await fetch(babylonLiteApiUrl, {
            headers: {
                Accept: "application/vnd.github+json",
                "User-Agent": "BabylonJS-Documentation-build",
            },
        });

        if (!response.ok) {
            return false;
        }

        const data = await response.json() as { private?: boolean };
        return data.private === false;
    } catch (error) {
        console.warn("Skipping Babylon Lite docs: unable to check public repository status.", error);
        return false;
    }
};

const clonePublicBabylonLiteRepository = () => {
    if (existsSync(join(babylonLiteTempRepoDirectory, babylonLiteDocsRelativeRoot))) {
        return babylonLiteTempRepoDirectory;
    }

    rmSync(babylonLiteTempRepoDirectory, { recursive: true, force: true });
    mkdirSync(babylonLiteTempDirectory, { recursive: true });

    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
    execSync(`git clone --depth 1 --filter=blob:none --sparse ${babylonLiteRepositoryUrl} ${babylonLiteTempRepoDirectory}`, { stdio: "inherit", env });
    // Cone mode (the default) only accepts directories; top-level files such as package.json,
    // tsconfig.base.json and typedoc.json are always checked out automatically.
    execSync("git sparse-checkout set docs packages/babylon-lite", { cwd: babylonLiteTempRepoDirectory, stdio: "inherit", env });

    return babylonLiteTempRepoDirectory;
};

export const getBabylonLiteRepositoryPath = async () => {
    cachedRepositoryPath ??= (async () => {
        const localRepositoryPath = getLocalBabylonLiteRepositoryPath();
        if (localRepositoryPath) {
            return localRepositoryPath;
        }

        if (process.env.NODE_ENV !== "production" && hasBabylonLiteDocs(babylonLiteTempRepoDirectory)) {
            return babylonLiteTempRepoDirectory;
        }

        if (!(await isBabylonLiteRepositoryPublic())) {
            console.log("Skipping Babylon Lite docs: BabylonJS/Babylon-Lite is not public.");
            return undefined;
        }

        return clonePublicBabylonLiteRepository();
    })();

    return cachedRepositoryPath;
};

const getBabylonLiteDocsRoot = async () => {
    const repositoryPath = await getBabylonLiteRepositoryPath();
    if (!repositoryPath) {
        return undefined;
    }

    const docsRoot = join(repositoryPath, babylonLiteDocsRelativeRoot);
    copyStaticFiles(docsRoot, babylonLitePublicDirectory);
    return docsRoot;
};

const getBabylonLiteRelativeMarkdownFiles = async () => {
    const docsRoot = await getBabylonLiteDocsRoot();
    if (!docsRoot) {
        return [];
    }

    return getMarkdownFiles(docsRoot).map((filePath) => relative(docsRoot, filePath).replace(/\\/g, "/"));
};

const createPlaceholderPageData = (): IDocumentationPageProps => {
    const content = "Babylon Lite documentation is coming on June 17. Please check back then.";
    return {
        id: ["lite"],
        breadcrumbs: [
            {
                name: docsFlavors.lite.label,
                url: docsFlavors.lite.basePath,
            },
        ],
        metadata: {
            title: docsFlavors.lite.label,
            description: "Babylon Lite documentation is coming on June 17.",
            keywords: "babylon lite, documentation",
            imageUrl: "",
            robots: "noindex, nofollow",
        },
        content,
        childPages: {},
        relatedArticles: {},
        relatedExternalLinks: [],
        lastModified: "",
        gitHubUrl: docsFlavors.lite.documentationGithubUrl,
    };
};

export const getBabylonLiteDocPaths = async () => {
    const relativeFiles = await getBabylonLiteRelativeMarkdownFiles();
    const landingRelativeFile = getLandingRelativeFile(relativeFiles);
    const paths = withLandingRelativeFileFirst(relativeFiles).map((relativeFile) => ({ params: { id: routeIdFromRelativeFile(relativeFile, landingRelativeFile) } }));
    return paths.length ? paths : [{ params: { id: ["lite"] } }];
};

export const buildBabylonLiteMenuItemsFromRelativeFiles = (relativeFiles: string[]): IMenuItem[] | undefined => {
    if (!relativeFiles.length) {
        return undefined;
    }
    const landingRelativeFile = getLandingRelativeFile(relativeFiles);
    const orderedRelativeFiles = withLandingRelativeFileFirst(relativeFiles);

    const rootItems: IMenuItem[] = [];
    const rootItemsByPath = new Map<string, IMenuItem>();

    const ensureItem = (pathParts: string[], name: string, url: string) => {
        const key = pathParts.join("/");
        const existing = rootItemsByPath.get(key);
        if (existing) {
            return existing;
        }

        const item: IMenuItem = { name, url, children: [] };
        rootItemsByPath.set(key, item);

        if (pathParts.length === 1) {
            rootItems.push(item);
        } else {
            const parent = rootItemsByPath.get(pathParts.slice(0, -1).join("/"));
            parent?.children?.push(item);
        }

        return item;
    };

    for (const relativeFile of orderedRelativeFiles) {
        const ids = idsFromRelativeFile(relativeFile);
        const displayIds = ids;
        const urlIds = relativeFile === landingRelativeFile ? [] : ids;

        displayIds.forEach((part, index) => {
            const pathParts = displayIds.slice(0, index + 1);
            const url = `${docsFlavors.lite.basePath}${index === displayIds.length - 1 ? (urlIds.length ? `/${urlIds.join("/")}` : "") : `/${ids.slice(0, index + 1).join("/")}`}`;
            ensureItem(pathParts, titleFromSlug(part), url);
        });
    }

    for (const item of rootItems) {
        if (item.children?.length) {
            item.url = item.children[0].url;
        }
    }

    return rootItems;
};

export const getBabylonLiteMenuItems = async (): Promise<IMenuItem[] | undefined> => {
    return buildBabylonLiteMenuItemsFromRelativeFiles(await getBabylonLiteRelativeMarkdownFiles());
};

export const getBabylonLitePageData = async (id: string[]): Promise<IDocumentationPageProps> => {
    const docsRoot = await getBabylonLiteDocsRoot();
    if (!docsRoot) {
        return createPlaceholderPageData();
    }

    const liteIds = id.slice(1);
    const relativeFiles = await getBabylonLiteRelativeMarkdownFiles();
    const landingRelativeFile = getLandingRelativeFile(relativeFiles);
    const effectiveIds = liteIds.length ? liteIds : idsFromRelativeFile(landingRelativeFile);
    const relativeFile = relativeFileFromIds(effectiveIds);
    const fullPath = join(docsRoot, relativeFile);

    if (!existsSync(fullPath)) {
        throw new Error(`Babylon Lite documentation file not found: ${fullPath}`);
    }

    const fileContents = readFileSync(fullPath, "utf-8");
    const parsed = matter(fileContents);
    const normalizedContent = rewriteBabylonLiteRelativeLinks(parsed.content, relativeFile, landingRelativeFile);
    const flavorMenuItems = await getBabylonLiteMenuItems();
    const fallbackTitle = titleFromSlug(basename(relativeFile, ".md"));
    const title = typeof parsed.data.title === "string" ? parsed.data.title : getTitleFromContent(parsed.content, fallbackTitle);
    const breadcrumbs = [
        {
            name: docsFlavors.lite.label,
            url: docsFlavors.lite.basePath,
        },
        ...effectiveIds.map((part, index) => ({
            name: titleFromSlug(part),
            url: `${docsFlavors.lite.basePath}/${effectiveIds.slice(0, index + 1).join("/")}`,
        })),
    ];

    return {
        id: id.length === 1 ? ["lite"] : id,
        breadcrumbs,
        metadata: {
            title,
            description: typeof parsed.data.description === "string" ? parsed.data.description : `${title} documentation for Babylon Lite.`,
            keywords: "babylon lite, documentation",
            imageUrl: "",
            robots: "noindex, nofollow",
        },
        content: escapeMdxJsxOutsideCodeBlocks(normalizedContent),
        childPages: {},
        relatedArticles: {},
        relatedExternalLinks: [],
        lastModified: statSync(fullPath).mtime.toUTCString(),
        gitHubUrl: `${docsFlavors.lite.githubUrl}/blob/master/docs/lite/${relativeFile}`,
        ...(flavorMenuItems ? { flavorMenuItems } : {}),
    };
};

const normalizeFrontmatterKey = (key: string) => {
    const splits = key.split("-");
    return splits
        .map((part, index) => {
            if (index === 0) {
                return part.toLowerCase();
            }
            return `${part[0].toUpperCase()}${part.substr(1).toLowerCase()}`;
        })
        .join("");
};

const applyFrontmatter = (metadata: MarkdownMetadata, frontmatter: Record<string, unknown>) => {
    Object.keys(frontmatter).forEach((key) => {
        (metadata as unknown as Record<string, unknown>)[normalizeFrontmatterKey(key)] = frontmatter[key];
    });
};

const getStringProp = (source: string, prop: string) => {
    const match = new RegExp(`${prop}="(.*?)"`).exec(source);
    return match ? match[1] : undefined;
};

const extractExampleReferences = (rawMarkdown: string): ContentGraphExampleReference[] => {
    const matches = Array.from(rawMarkdown.matchAll(/(<(Playground|nme|nge|NME|NGE|NRGE|nrge|SFE|sfe).*id="([A-Za-z0-9#]*)".*\/>)/g));

    return matches.map(([, full, type, id]) => {
        const typePlayground = type === "Playground" ? "pg" : type.toLowerCase();
        return {
            type: typePlayground as ContentGraphExampleReference["type"],
            id,
            imageUrl: getStringProp(full, "image"),
            engine: getStringProp(full, "engine") as ContentGraphExampleReference["engine"],
            snapshot: getStringProp(full, "snapshot"),
            title: getStringProp(full, "title"),
            description: getStringProp(full, "description"),
            category: getStringProp(full, "category"),
            isMain: /isMain={true}/.test(full),
        };
    });
};

const extractInternalLinks = (rawMarkdown: string) => {
    return Array.from(rawMarkdown.matchAll(/]\(\/(.*?)\)/g))
        .map((match) => match[1].replace(/\)/g, "").split("#")[0].split(" ")[0])
        .filter((link) => link.indexOf(".") === -1 && link.indexOf("/typedoc") === -1 && link.indexOf("/packages") === -1);
};

const buildDefaultMetadata = (title: string): MarkdownMetadata => ({
    title,
    description: `Documentation page for ${title}`,
    keywords: `babylon lite, documentation, ${title}`,
});

const createBabylonLiteContentGraphFromDocsRoot = (docsRoot: string): ContentGraph => {
    const files = withLandingRelativeFileFirst(getMarkdownFiles(docsRoot)
        .map((filePath) => relative(docsRoot, filePath).replace(/\\/g, "/"))
        .sort());
    const landingRelativeFile = getLandingRelativeFile(files);

    const pages: ContentGraphPage[] = files.map((relativeFile, index) => {
        const fullPath = join(docsRoot, relativeFile);
        const rawMarkdown = readFileSync(fullPath, "utf-8");
        const { content: parsedContent, frontmatter } = parseMarkdownFrontmatter(rawMarkdown);
        const normalizedContent = rewriteBabylonLiteRelativeLinks(parsedContent, relativeFile, landingRelativeFile);
        const effectiveIds = idsFromRelativeFile(relativeFile);
        const id = routeIdFromRelativeFile(relativeFile, landingRelativeFile);
        const title = getTitleFromContent(normalizedContent, titleFromSlug(basename(relativeFile, ".md")));
        const metadata = buildDefaultMetadata(title);
        applyFrontmatter(metadata, frontmatter);

        return {
            id,
            route: routeFromId(id),
            docItem: { friendlyName: metadata.title, content: relativeFile.replace(/\.md$/, "") },
            contentPath: relativeFile.replace(/\.md$/, ""),
            sourcePath: fullPath,
            rawContent: escapeMdxJsxOutsideCodeBlocks(normalizedContent),
            frontmatter,
            metadata,
            breadcrumbs: [
                { name: docsFlavors.lite.label, url: docsFlavors.lite.basePath },
                ...effectiveIds.map((part, breadcrumbIndex) => ({
                    name: titleFromSlug(part),
                    url: `${docsFlavors.lite.basePath}/${effectiveIds.slice(0, breadcrumbIndex + 1).join("/")}`,
                })),
            ],
            childIds: [],
            previousId: index > 0 ? routeIdFromRelativeFile(files[index - 1], landingRelativeFile) : undefined,
            nextId: index < files.length - 1 ? routeIdFromRelativeFile(files[index + 1], landingRelativeFile) : undefined,
            furtherReading: metadata.furtherReading,
            internalLinks: extractInternalLinks(normalizedContent),
            examples: extractExampleReferences(normalizedContent),
            lastModified: statSync(fullPath).mtime,
            gitHubUrl: `${docsFlavors.lite.githubUrl}/blob/master/docs/lite/${relativeFile}`,
        };
    });

    const pagesByRoute = Object.fromEntries(pages.map((page) => [page.route, page]));
    const pagesByContentPath = pages.reduce<Record<string, ContentGraphPage[]>>((lookup, page) => {
        if (page.contentPath) {
            lookup[page.contentPath] = [...(lookup[page.contentPath] || []), page];
        }
        return lookup;
    }, {});
    const routeManifest: ContentGraphRouteParams[] = pages.map((page) => ({ params: { id: page.id, content: page.contentPath } }));

    return {
        pages,
        pagesByRoute,
        pagesByContentPath,
        routeManifest,
    };
};

export const buildBabylonLiteContentGraphFromDocsRoot = createBabylonLiteContentGraphFromDocsRoot;

export const getBabylonLiteContentGraph = async () => {
    cachedContentGraph ??= (async () => {
        const docsRoot = await getBabylonLiteDocsRoot();
        return docsRoot ? createBabylonLiteContentGraphFromDocsRoot(docsRoot) : undefined;
    })();

    return cachedContentGraph;
};

export const getBabylonLitePackageConfig = () => {
    const packageJsonPath = join("packages", "babylon-lite", "package.json");
    return {
        npmPackage: "babylon-lite",
        repoPath: "packages/babylon-lite",
        entryPoint: "packages/babylon-lite/src/index.ts",
        packageJsonPath,
    };
};

export const getBabylonLitePackageVersion = async () => {
    const repositoryPath = await getBabylonLiteRepositoryPath();
    if (!repositoryPath) {
        return undefined;
    }

    const packageJson = readJson(join(repositoryPath, "packages", "babylon-lite", "package.json"));
    return typeof packageJson.version === "string" ? packageJson.version : undefined;
};

export const clearBabylonLiteTypeDocArtifacts = () => {
    rmSync(babylonLiteTypeDocTempDirectory, { recursive: true, force: true });
    rmSync(babylonLiteTypeDocSearchDirectory, { recursive: true, force: true });
};
