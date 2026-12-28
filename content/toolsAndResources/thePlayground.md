---
title: Playground
image:
description: Learn about the incredibly powerful playground, the online Babylon.js IDE.
keywords: babylon.js, tools, resources, playground
further-reading:
  - title: Textures Directly Available to the Playground
    url: /toolsAndResources/assetLibraries/availableTextures
  - title: Meshes Available to Import into the Playground
    url: /toolsAndResources/assetLibraries/availableMeshes
  - title: Using External Assets in the Playground
    url: /toolsAndResources/thePlayground/externalPGAssets
  - title: How to Use The Inspector in Projects
    url: /toolsAndResources/inspectorv2
  - title: Make your own Snippet Server
    url: /toolsAndResources/thePlayground/yourOwnSnippetServer
video-overview:
video-content:
---

## The Playground

The place to try out coding with Babylon.js. [Playground](https://playground.babylonjs.com/)

Experimenting and changing any code in the playground and clicking on the **Run** button will not affect any original code in the playground you are currently using.
Original code can be restored by refreshing the browser.

You can write the code in JavaScript or TypeScript. The Playground compiles the code to JavaScript in the background before rendering.

### Package IntelliSense in Playground Next ESM

Playground Next documents that use the generic browser ESM runtime get code completion and diagnostics for bare npm package imports. The editor loads declarations for the same exact package versions that **Run** and **Save** use, so the types describe the code that runs.

The default generic ESM template uses [`@babylonjs/lite-gl`](https://www.npmjs.com/package/@babylonjs/lite-gl):

```javascript
import { clearEngine, createGLEngine, disposeGLEngine } from "@babylonjs/lite-gl";

export default function ({ canvas }) {
    const engine = createGLEngine(canvas);
    clearEngine(engine, { color: { r: 0.25, g: 0.5, b: 0.75 } });
    return () => disposeGLEngine(engine);
}
```

The editor reuses exact versions saved with the document. For a package without a saved version, it resolves one exact npm version for the open document and **Save** records that pin. Value imports, type-only imports, and type re-exports all participate in IntelliSense, even when another document file cannot compile. If saved imports disagree about a package version, imports that remain in the compiled JavaScript select the runtime version, and type-only imports from that package use the same version.

Declarations are loaded from the Playground's ESM CDN according to the package's export metadata, preferring the browser export condition. Custom URL mappings in the document are still used at runtime, but are not used to acquire declarations.

If a package has no usable declarations, a required declaration is missing, a JSON re-export cannot be followed, or the declaration graph exceeds 128 files or 2 MiB, the editor treats that package as untyped instead of installing an incomplete type graph. Side-effect-only asset imports, such as a stylesheet imported by a declaration, do not invalidate otherwise usable types. Declaration reads use up to four concurrent requests. Confirmed missing files are cached, while temporary network failures are retried after the next edit or when the document is reopened. Switching documents cancels pending declaration reads.

### Scene creation functions

Usually you'll want to place your scene creation code in the already defined `createScene` function. But sometimes, you might want to substitute it for the `delayCreateScene` function, which allows you to return a scene without a camera (because for instance you plan to create the camera after an asynchronous mesh load, like: <Playground id="TVHK90#113" title="delayCreateScene example" description="An example of a Playground scene defined using the delayCreateScene function" image="/img/playgroundsAndNMEs/delayCreateSceneExample.webp"/>).

You can also override the engine creation by defining the `createEngine` function. This can be useful if you want to test a scene without antialiasing, for example: <Playground id="#NCWBUU#1" title="createEngine example" description="How to use createEngine on the playground to customize engine creation" image="/img/playgroundsAndNMEs/createEnginePG.webp"/>

## Overview

![Playground Overview](/img/how_to/Introduction/playground.webp)

The Playground consists of four areas:

- A menu bar at the top.
- A links bar at the bottom.
- A coding editor on the left
- A rendering area on the right.

The space for the coding editor and rendering area can be adjusted by dragging the vertical bar between them.

## The Menu

![Playground Menu](/img/how_to/Introduction/pgmenu.webp)

In Typescript mode the menu has an orange color theme:

![Playground Typescript Menu](/img/how_to/Introduction/pgmenu_ts.webp)

### Large Screen

- **Title and Version**: As stated.
- **Language**: TypeScript/JavaScript switch.
- **Run**: Commands the playground to try to render your scene.
- **Save**: Causes your scene to be permanently stored in the playground's database and it will issue a unique URL for each save. On save you will be asked to complete the metadata so that it can be searched for. Once saved it is a good idea to bookmark the page so you can return to it later. You could then share the URL with others, for example, if it is not working as you expect you can ask a question in the forum along with the link to your playground.
- **Download**: Allows you to download a zip file named _sample.zip_. Once downloaded and unzipped, you will see a file named `index.html`
  which contains everything necessary to run the code in your browser, including links to external _Babylon.js_ and other files.
- **New**: Places a basic `createScene()` function into the editor along with code to initialize the scene variable and provide a camera.
- **Clear**: Empties all the code out of the playground editor. You could then paste in any createScene function you are working on locally.
- **Settings**: The Settings button has a submenu with extra options
  - _Theme_: Choose the theme for the playground
  - _Font size_: Set the font size in the editor.
  - _Safe Mode_: When the checkbox is ticked the playground issues a "leaving the page?" confirmation warning when you try to unload/reload a freshly-edited, un-saved scene.
  - _Editor_: The checkbox hides or un-hides the editor portion of the playground.
  - _Full Screen_: Makes the render area full screen.
  - _Editor Full Screen_: Makes the editor area full screen.
  - _Format Code_: Pretty prints the code.
  - _Minimap_: Display the minimap of the code editor.
  - _Metadata_: This is where you describe your playground, allowing yourself and others to search the playground database for examples of use.
- **Version**: Allows and shows your choice of the Babylon.js framework, either the current stable one or the latest preview version.
- **Examples**: A drop-down menu that gives examples of playgrounds with a search filter.

### Small Screens

![Playground Typescript Menu](/img/how_to/Introduction/smallScreensPG.webp)

- **Menu**: Contains Run, New, Clear, Save and Zip as submenus.
- **Code/Scene**: Bottom Left Corner - switch between Code and Scene views.

## Playground URL formats and templates

After editing, any saves of the playground are numbered incrementally from one. For example:

- https://playground.babylonjs.com/#6F0LKI#1
- https://playground.babylonjs.com/#6F0LKI#2
- etc...

Some useful HTML templates are also available:

| Template                                                           | Description                                                                                          |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [full.html](https://playground.babylonjs.com/full.html#6F0LKI#2)   | Shows the render area in full screen                                                                 |
| [frame.html](https://playground.babylonjs.com/frame.html#6F0LKI#2) | Shows the render area in full screen, but with a bottom toolbar showing FPS, reload and edit buttons |
| [debug.html](https://playground.babylonjs.com/debug.html#6F0LKI#2) | Uses a debug version of Babylon.js                                                                   |

## Forum sharing

Of course, the Playground is extremely useful for getting help from the community. In the forum, simply paste the link to your playground.

You can also embed your playground directly in your message using an iframe. But use this sparingly, because it will slow down the loading of your topic.

```html
<iframe src="https://playground.babylonjs.com/frame.html#6F0LKI#2" width="400px" height="250px"></iframe>
```

![playground forum sharing ways](/img/features/pgsupport/pg-forum-sharing-ways.webp)

## Compilation Errors

![compilation error popup](/img/features/pgsupport/pg-compilation-error.webp)

Any errors in your playground are flagged with a red pop-up box containing limited information. After making an adjustment to your code, you need not close the compilation error pop-up. It should close automatically at the next Run, if all errors have been corrected.

## Focus

Whenever a scene in the Playground requires the use of keys to move an object, such as a mesh or camera, the rendering area needs to have focus. After running the Playground, ensure that the render area has focus by clicking inside it before using the keys.
