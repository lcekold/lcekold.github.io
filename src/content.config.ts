import {defineCollection} from 'astro:content';
import {file} from 'astro/loaders';

/* 元数据清单与正文分开存储，目录页无需把全部长文载入内存。 */
const notes = defineCollection({ loader: file('./.cache/notes.json') });
const projects = defineCollection({ loader: file('./.cache/projects.json') });
export const collections = { notes, projects };
