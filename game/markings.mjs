// Appendix 2 to Russian Road Rules, consolidated edition dated 2026-08-28.
const horizontal = 'https://www.consultant.ru/document/cons_doc_LAW_2709/8b4d779e30a40c4f48df8edd7c7d2e1a12e91d77/';
const vertical = 'https://www.consultant.ru/document/cons_doc_LAW_2709/438c1121182de8bf8439dec90f602392ec7e9bf8/';

const horizontalIds = '1.1 1.2 1.3 1.4 1.5 1.6 1.7 1.8 1.9 1.10 1.11 1.12 1.13 1.14.1 1.14.2 1.14.3 1.15 1.16.1 1.16.2 1.16.3 1.17.1 1.17.2 1.18 1.19 1.20 1.21 1.22 1.23.1 1.23.2 1.23.3 1.24.1 1.24.2 1.24.3 1.24.4 1.24.5 1.24.6 1.24.7 1.25 1.26';
const verticalIds = '2.1.1 2.1.2 2.1.3 2.2 2.3 2.4 2.5 2.6 2.7';

export const markingReferences = Object.fromEntries([
  ...horizontalIds.split(' ').map((id) => [`marking:${id}`, horizontal]),
  ...verticalIds.split(' ').map((id) => [`marking:${id}`, vertical]),
]);
