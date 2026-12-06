export type BlockType =
    | 'heading'
    | 'paragraph'
    | 'list'
    | 'callout'
    | 'note'
    | 'divider'
    | 'code'
    | 'output'
    | 'sql_output'
    | 'explanation'
    | 'exercise'
    | 'quiz'
    | 'theory'
    | 'table'
    | 'erd'
    | 'image'
    | 'video'
    | 'iframe';

export interface LessonBlock {
    id: string;
    type: BlockType;
    title?: string;
    content: string;
    headingLevel?: 'H1' | 'H2' | 'H3';
    language?: string;
    showLineNumbers?: boolean;
    allowCopy?: boolean;
    theme?: 'Dark' | 'Light';
    fontSize?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
    // Table / Output
    tableHeaders?: string[];
    tableRows?: string[][];
    tableNote?: string;
    tableAlignments?: ('left' | 'center' | 'right')[];
    // Code: the original fence info string (e.g. "text", "py title=x"), kept so an edited block keeps its tag
    fenceInfo?: string;
    // Callout / Explanation
    calloutType?: 'info' | 'tip' | 'warning' | 'important' | 'caution' | 'explanation';
    // Exercise
    solutionCode?: string;
    isSolutionVisible?: boolean;
    // Advanced
    htmlId?: string;
    internalNote?: string;
    // Where the block came from in the loaded markdown; lets an untouched block be saved byte-for-byte
    source?: BlockSource;
}

export interface BlockSource {
    /** Exact markdown of the block as it was loaded */
    raw: string;
    /** What the serializer produced for the block right after loading; equal output means "not edited" */
    serialized: string;
    /** Position of the block in the loaded document */
    order: number;
    /** Exact text between the previous loaded block and this one */
    gapBefore: string;
}

export interface PaletteItem {
    type: BlockType;
    label: string;
    icon: React.ReactNode;
}

export interface PaletteCategory {
    title: string;
    items: PaletteItem[];
}
