import { getBabylonLiteContentGraph } from "../lib/babylonLiteDocs";
import { formatContentValidationReport, validateDocumentationContent } from "../lib/contentGraph/validateContentGraph";

async function main() {
    const liteGraph = await getBabylonLiteContentGraph();
    const additionalRoutes = liteGraph ? new Set(Object.keys(liteGraph.pagesByRoute)) : undefined;
    const report = validateDocumentationContent({ additionalRoutes });

    console.log(formatContentValidationReport(report));

    if (!report.isValid) {
        process.exitCode = 1;
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});