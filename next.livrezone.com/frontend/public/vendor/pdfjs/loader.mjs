import * as pdfjsLib from "/vendor/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
window.__livrezonePdfjs = pdfjsLib;
window.dispatchEvent(new CustomEvent("livrezone:pdfjs-ready"));
