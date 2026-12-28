import type { TestDocumentFormat } from '../documents/types.js'
import type { TestMediaFormat } from '../media/types.js'

/** The document samples of every folder — `document.<format>`. */
export const UPLOAD_FOLDER_DOCUMENTS: readonly TestDocumentFormat[] = Object.freeze(['md', 'txt', 'html', 'docx', 'doc', 'pdf'])

/** The media samples of every folder — `sample.<format>`. */
export const UPLOAD_FOLDER_MEDIA: readonly TestMediaFormat[] = Object.freeze(['mp3', 'wav', 'mp4', 'webm', 'png', 'jpg'])

/** Two samples under the plain names a person's files have. */
export const UPLOAD_FOLDER_PHOTO = 'photo.png'
export const UPLOAD_FOLDER_NOTES = 'notes.txt'

/** Documents one call makes at most, and the characters of each one's text. */
export const UPLOAD_FOLDER_MAKE_MAX = 20
export const UPLOAD_FOLDER_TEXT_CHARS = 40_000

/** The name of a made document: one plain file name whose extension is a format the kit writes. */
export const UPLOAD_FOLDER_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,120}\.(md|txt|html|docx|doc|pdf)$/u
