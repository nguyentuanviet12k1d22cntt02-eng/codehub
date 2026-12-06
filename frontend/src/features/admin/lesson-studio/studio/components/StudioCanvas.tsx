import React from 'react';
import { Droppable, Draggable, type DroppableProvided, type DraggableProvided } from '@hello-pangea/dnd';
import { StudioFormattingToolbar } from './StudioFormattingToolbar';
import { StudioBlockCard } from './StudioBlockCard';
import type { BlockType, LessonBlock } from '../types';
import { applyRichTextFormat } from '../richTextCommands';

interface StudioCanvasProps {
    blocks: LessonBlock[];
    selectedBlockId: string;
    isDarkTheme: boolean;
    onSelectBlock: (id: string) => void;
    onDeleteBlock: (id: string) => void;
    onUpdateActiveBlock: (fields: Partial<LessonBlock>) => void;
    /** Update one block by id: edits inside a card always go to that card's block, whichever is selected */
    onUpdateBlock: (id: string, fields: Partial<LessonBlock>) => void;
    onInsertBlockAt: (type: BlockType, index: number) => void;
    onAddBlock: (type: BlockType) => void;
}

export const StudioCanvas: React.FC<StudioCanvasProps> = ({
    blocks,
    selectedBlockId,
    isDarkTheme,
    onSelectBlock,
    onDeleteBlock,
    onUpdateActiveBlock,
    onUpdateBlock,
    onInsertBlockAt,
    onAddBlock
}) => {
    const activeBlock = blocks.find(b => b.id === selectedBlockId);

    const handleApplyFormat = applyRichTextFormat;

    // Heading <-> paragraph: the text moves between the heading line and the paragraph body
    const handleChangeHeadingLevel = (level: 'H1' | 'H2' | 'H3' | 'P') => {
        if (!activeBlock) return;
        if (activeBlock.type === 'heading') {
            if (level !== 'P') {
                onUpdateActiveBlock({ headingLevel: level });
            } else {
                const body = (activeBlock.content || '').trim();
                onUpdateActiveBlock({ type: 'paragraph', content: [activeBlock.title || '', body].filter(Boolean).join('\n\n'), title: '' });
            }
        } else if (activeBlock.type === 'paragraph' && level !== 'P') {
            onUpdateActiveBlock({ type: 'heading', headingLevel: level, title: (activeBlock.content || '').replace(/\s+/g, ' ').trim(), content: '' });
        }
    };

    // Text formatting acts on text fields; these blocks have none
    const formattingDisabled = !activeBlock || ['code', 'iframe', 'divider', 'image', 'video'].includes(activeBlock.type);
    const activeLevel = activeBlock?.type === 'heading' ? (activeBlock.headingLevel || 'H2')
        : activeBlock?.type === 'paragraph' ? 'P' : null;

    // "Đoạn văn #n" counts paragraphs only
    const paragraphNumbers = new Map<string, number>();
    blocks.filter(b => b.type === 'paragraph').forEach((b, i) => paragraphNumbers.set(b.id, i + 1));

    const handleInsertBlockFromToolbar = (type: BlockType) => {
        const activeIndex = blocks.findIndex(b => b.id === selectedBlockId);
        if (activeIndex >= 0) {
            onInsertBlockAt(type, activeIndex);
        } else {
            onAddBlock(type);
        }
    };

    return (
        <div className={`flex-1 flex flex-col overflow-hidden ${
            isDarkTheme ? 'bg-[#09090c]' : 'bg-[#f1f5f9]'
        }`}>
            {/* 1. STICKY TOP TOOLBAR: CỐ ĐỊNH KHI CUỘN NỘI DUNG */}
            <div className={`px-6 py-2.5 border-b flex justify-center flex-shrink-0 z-30 shadow-sm backdrop-blur-md ${
                isDarkTheme ? 'bg-[#121217]/95 border-white/10' : 'bg-white/95 border-slate-200'
            }`}>
                <div className="w-full max-w-4xl">
                    <StudioFormattingToolbar
                        isDarkTheme={isDarkTheme}
                        activeHeadingLevel={activeLevel}
                        onChangeHeadingLevel={handleChangeHeadingLevel}
                        formattingDisabled={formattingDisabled}
                        onApplyFormat={handleApplyFormat}
                        onInsertBlock={handleInsertBlockFromToolbar}
                    />
                </div>
            </div>

            {/* 2. SCROLLABLE LESSON BLOCKS CANVAS */}
            <div className="flex-1 p-6 overflow-y-auto flex justify-center">
                <div className="w-full max-w-4xl">
                    <Droppable droppableId="lesson-blocks-droppable">
                        {(provided: DroppableProvided) => (
                            <div
                                {...provided.droppableProps}
                                ref={provided.innerRef}
                                className="space-y-[3px] min-h-[300px]"
                            >
                                {blocks.map((block, index) => {
                                    const isSelected = selectedBlockId === block.id;

                                    return (
                                        <Draggable key={block.id} draggableId={block.id} index={index}>
                                            {(providedDraggable: DraggableProvided) => (
                                                <div
                                                    ref={providedDraggable.innerRef}
                                                    {...providedDraggable.draggableProps}
                                                    className="relative"
                                                >
                                                    {/* Main Block Card */}
                                                    <StudioBlockCard
                                                        block={block}
                                                        index={index}
                                                        paragraphNumber={paragraphNumbers.get(block.id)}
                                                        isSelected={isSelected}
                                                        isDarkTheme={isDarkTheme}
                                                        providedDraggable={providedDraggable}
                                                        onSelect={() => onSelectBlock(block.id)}
                                                        onDelete={() => onDeleteBlock(block.id)}
                                                        onUpdateActiveBlock={(fields) => onUpdateBlock(block.id, fields)}
                                                    />
                                                </div>
                                            )}
                                        </Draggable>
                                    );
                                })}
                                {provided.placeholder}
                            </div>
                        )}
                    </Droppable>
                </div>
            </div>
        </div>
    );
};
