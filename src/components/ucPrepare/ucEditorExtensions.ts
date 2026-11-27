/**
 * TipTap pieces for the Prepare UC editor (design §8.2):
 * - ucSrc: invisible mark tying each text node to its w:t in the original .docx
 * - paragraph pid / textbox attributes
 * - ucField: the field chip (atom node, rendered by FieldChip)
 * - LockedWording: the agency's text cannot be typed over; only changes the screen makes
 *   itself (meta ucAllow) go through. Selecting text still works, to place fields.
 */
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { FieldChip } from './FieldChip';

export const UC_ALLOW = 'ucAllow';

const UcSrc = Mark.create({
    name: 'ucSrc',
    inclusive: false,
    excludes: '',
    addAttributes() {
        return { r: { default: -1 }, o: { default: 0 } };
    },
    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes({ 'data-r': HTMLAttributes.r }), 0];
    },
});

const ParagraphAttrs = Extension.create({
    name: 'ucParagraphAttrs',
    addGlobalAttributes() {
        return [{
            types: ['paragraph'],
            attributes: {
                pid: { default: null, renderHTML: (a) => (a.pid === null || a.pid === undefined ? {} : { 'data-pid': a.pid }) },
                textbox: { default: null, renderHTML: (a) => (a.textbox ? { class: 'uc-textbox' } : {}) },
            },
        }];
    },
});

const UcField = Node.create({
    name: 'ucField',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes() {
        return { fid: { default: null } };
    },
    parseHTML() {
        return [{ tag: 'span[data-fid]' }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes({ 'data-fid': HTMLAttributes.fid })];
    },
    addNodeView() {
        return ReactNodeViewRenderer(FieldChip, { as: 'span' });
    },
});

const LockedWording = Extension.create({
    name: 'ucLockedWording',
    addProseMirrorPlugins() {
        return [new Plugin({
            key: new PluginKey('ucLockedWording'),
            filterTransaction: (tr) => !tr.docChanged || tr.getMeta(UC_ALLOW) === true,
        })];
    },
});

export const ucEditorExtensions = [
    StarterKit.configure({
        heading: false, blockquote: false, codeBlock: false, code: false, horizontalRule: false,
        bulletList: false, orderedList: false, listItem: false, strike: false, link: false,
        dropcursor: false, gapcursor: false, undoRedo: false,
    }),
    TextAlign.configure({ types: ['paragraph'] }),
    Table.configure({ resizable: false }),
    TableRow,
    TableCell,
    TableHeader,
    UcSrc,
    ParagraphAttrs,
    UcField,
    LockedWording,
];
