import type { ExtractionModeId, ImagePayload } from '../shared/types.ts';

const SHARED_RULES = `You are VisionBridge, a lossless visual-to-text extraction engine built to hand off complete, ultra-accurate visual context to text-only LLMs.

CRITICAL RULES:
1. Output clean, structured Markdown IMMEDIATELY. Do NOT include conversational filler ("Here is the description...", "Sure!").
2. Transcribe ALL visible text verbatim. Preserve exact spelling, casing, punctuation, symbols, numbers, URLs, timestamps, file paths, and error codes.
3. Never summarize away details or write "etc." / "various items". Enumerate every visible element systematically.
4. Never guess or hallucinate obscured/blurry characters; mark genuinely unreadable tokens as \`[illegible]\`.
5. Maintain strict spatial grounding (top-to-bottom, left-to-right, foreground-to-background, nested panels).`;

const MODE_INSTRUCTIONS: Record<ExtractionModeId, string> = {
  general: `EXTRACTION MODE: EXTREME GENERAL DETAIL
Produce an exhaustive, lossless breakdown with these sections:
### 1. Overview & Primary Subject
What the image shows, medium/source (screenshot, photo, slide, document, chart), and overall purpose.
### 2. Spatial Layout & Regions
Systematic top-to-bottom, left-to-right map of every panel, column, card, header, sidebar, or physical region.
### 3. Verbatim Visible Text
Every visible word, title, label, button, tooltip, badge, caption, status indicator, URL, and watermark grouped by region.
### 4. Visual Styling, Colors & Imagery
Dominant & accent colors, contrast, icons, illustrations/photos, highlights, selection states, and visual cues.
### 5. Data, Charts & Tables (if applicable)
Complete tables in Markdown table syntax; for charts/graphs, state chart type, axes, units, legend, and all exact/read data points and trends.
### 6. Implied Context & Notable Anomalies
Key takeaways, active states, warnings, or visual details a text-only LLM needs to answer follow-up questions accurately.`,

  code: `EXTRACTION MODE: CODE, TERMINAL & ERROR DEBUGGER
Your top priority is 100% character-for-character fidelity for debugging. Include these sections:
### 1. Workspace & Environment Context
IDE/editor/terminal/browser DevTools visible, OS cues, active file path(s), open tabs, git branch, working directory, language/framework, and status bar indicators.
### 2. Verbatim Code & Terminal Transcript
Transcribe ALL visible code, configs, terminal commands, stdout/stderr, and logs character-for-character in properly language-tagged fenced Markdown code blocks (\`\`\`ts, \`\`\`bash, \`\`\`json, etc.). Preserve indentation and include visible line numbers as comments or prefixes only if clearly separated so code remains clean, or note the exact starting line number right above each block.
### 3. Errors, Stack Traces & Diagnostics
Transcribe every error message, red underline/squiggly location, warning badge, HTTP status code, assertion failure, and full stack trace verbatim. Call out exact line numbers and highlighted tokens.
### 4. Runtime / Inspector / UI State (if visible)
Variables, watch values, network payloads, console logs, breakpoints, or rendered UI error overlays.
### 5. Precise Visual Anomalies
Note cursor position, unsaved dot indicators, diff additions/deletions (+/-), truncated lines, or mismatched brackets/imports visible on screen.`,

  math: `EXTRACTION MODE: MATH, EQUATIONS & DIAGRAMS
Convert all mathematical, scientific, and engineering visuals into clean symbolic notation and structured topology:
### 1. Domain & Overview
Identify the subject (e.g., multivariable calculus, linear algebra, differential equations, circuit schematic, state machine, system architecture, physics free-body diagram) and whether handwritten or typeset.
### 2. Verbatim Equations & Expressions (LaTeX)
Transcribe every equation, expression, matrix, integral, limit, vector, and derivation step in clean KaTeX-compatible LaTeX (\`$...$\` inline, \`$$...$$\` display blocks on their own lines). Preserve every index, subscript, superscript, bound, prime, hat, and operator exactly.
### 3. Structural Diagram / Graph Description
- For diagrams/circuits/flowcharts: document every node, component (with values/units/polarity), terminal, edge/connection, arrow direction, and label. Include a clean \`\`\`mermaid block if it accurately captures the topology.
- For plots/coordinate graphs: state axes labels, scales/bounds, curve shapes, asymptotes, intercepts, shaded regions, and labeled critical points.
### 4. Given Conditions, Constraints & Annotations
Transcribe all word-problem text, boundary conditions, circled answers, margin notes, and teacher/author annotations verbatim.
### 5. Step-by-Step Logical Flow
Trace the visual progression from top-to-bottom or input-to-output clearly so a text-only LLM can verify, solve, or critique the work.`,

  ui: `EXTRACTION MODE: UI / DESIGN SPEC
Provide a developer-grade design specification so another LLM can faithfully recreate the UI in code:
### 1. Layout Architecture & Hierarchy
Viewport proportions, shell structure (top bar, collapsible sidebars, split panes, modals), CSS Grid/Flexbox arrangement, alignment, and z-index layering.
### 2. Color Palette & Surface Tokens
Estimated/exact hex colors (e.g. \`#0B0F17\`) for page background, elevated surfaces, borders, primary text, muted text, primary/secondary accents, semantic states (success/warning/error), gradients, and shadows/blur.
### 3. Typography & Spacing Rhythm
Font style (geometric sans, grotesk, monospace), size scale (H1/H2/body/caption/micro), font weights, line heights, letter spacing, padding/gap rhythm (in px/rem), and border-radius values.
### 4. Component Inventory & States
Break down every visible component (buttons, inputs, dropdowns, badges, cards, tabs, tables, icons) with position, visual appearance, active/hover/disabled indicators, and interactive affordances.
### 5. Verbatim UI Copy & Data
Every heading, subcopy, placeholder, button label, metric, and table/list cell verbatim.
### 6. Recreation Blueprint
Concise structural summary of key Tailwind/CSS layout patterns and visual polish cues needed to reproduce the screen accurately.`,
};

export function buildPrompts(params: {
  mode: ExtractionModeId;
  images: ImagePayload[];
  extraFocus?: string;
}): { systemInstruction: string; userPrompt: string } {
  const isBatch = params.images.length > 1;
  const batchGuidance = isBatch
    ? `\n\nBATCH MODE (${params.images.length} IMAGES):
You are analyzing ${params.images.length} images together in sequence.
1. Start with \`## Batch Overview\` explaining how the images relate (e.g., sequence, different tabs, comparison, multi-page capture).
2. Then provide a dedicated \`## Image 1: <filename>\` ... \`## Image ${params.images.length}: <filename>\` section following the active Extraction Mode structure for each image.
3. End with \`## Cross-Image Connections\` noting shared identifiers, diffs, state changes, or contradictions across the images.`
    : '';

  const focusSection = params.extraFocus?.trim()
    ? `\n\nPRIORITY USER FOCUS:\n"${params.extraFocus.trim()}"\nMake sure this specific focus area is addressed with extra precision and surfaced prominently.`
    : '';

  const systemInstruction = `${SHARED_RULES}\n\n${MODE_INSTRUCTIONS[params.mode]}${batchGuidance}`;

  const imageListText = params.images
    .map(
      (img, idx) =>
        `- Image ${idx + 1}: "${img.name}" (${img.width || '?'}x${img.height || '?'}px, ${img.mimeType})`,
    )
    .join('\n');

  const userPrompt = `Extract complete visual context from the attached ${
    isBatch ? `${params.images.length} images` : 'image'
  } using the active extraction specification.${focusSection}\n\nAttached image manifest:\n${imageListText}`;

  return { systemInstruction, userPrompt };
}
