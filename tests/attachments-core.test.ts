import { describe, expect, it } from "vitest";
import {
  attachmentDownloadHref,
  attachmentInlineHref,
  attachmentKindLabel,
  classifyAttachment,
  formatAttachmentSize,
  getAttachmentPreviewMode,
  getFileExtension,
  inferAttachmentMime,
  sanitizeAttachmentFilename,
} from "@/lib/attachments-core";

describe("attachments-core", () => {
  it("extracts safe lowercase extensions", () => {
    expect(getFileExtension("report.PDF")).toBe(".pdf");
    expect(getFileExtension("archive.tar.gz")).toBe(".gz");
    expect(getFileExtension(".gitignore")).toBe("");
    expect(getFileExtension("README")).toBe("");
  });

  it("sanitizes filenames and strips traversal or invalid characters", () => {
    expect(sanitizeAttachmentFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeAttachmentFilename("项目设计文档:2027?.pdf")).toBe("项目设计文档2027.pdf");
    expect(sanitizeAttachmentFilename("   ")).toBe("未命名附件");
    expect(sanitizeAttachmentFilename("..")).toBe("未命名附件");
  });

  it("classifies file types accurately", () => {
    expect(classifyAttachment("paper.pdf")).toBe("pdf");
    expect(classifyAttachment("budget.xlsx")).toBe("spreadsheet");
    expect(classifyAttachment("spec.docx")).toBe("document");
    expect(classifyAttachment("deck.pptx")).toBe("presentation");
    expect(classifyAttachment("bundle.zip")).toBe("archive");
    expect(classifyAttachment("index.ts")).toBe("code");
    expect(classifyAttachment("notes.md")).toBe("text");
    expect(classifyAttachment("photo.webp")).toBe("image");
    expect(classifyAttachment("voice.mp3")).toBe("audio");
    expect(classifyAttachment("demo.mp4")).toBe("video");
    expect(classifyAttachment("mystery.bin")).toBe("other");
  });

  it("blocks executable inline MIME types for security", () => {
    expect(inferAttachmentMime("page.html", "text/html")).toBe("text/plain; charset=utf-8");
    expect(inferAttachmentMime("script.js", "application/javascript")).toBe("text/plain; charset=utf-8");
    expect(inferAttachmentMime("unknown.xyz", "text/html")).toBe("application/octet-stream");
    expect(getAttachmentPreviewMode("icon.svg", "image/svg+xml")).toBeNull();
    expect(getAttachmentPreviewMode("page.html", "text/html")).toBe("text");
    expect(getAttachmentPreviewMode("manual.pdf", "application/pdf")).toBe("pdf");
    expect(getAttachmentPreviewMode("archive.zip", "application/zip")).toBeNull();
  });

  it("formats sizes, labels, and URLs", () => {
    expect(formatAttachmentSize(500)).toBe("500 B");
    expect(formatAttachmentSize(1536)).toBe("1.5 KB");
    expect(formatAttachmentSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(attachmentKindLabel("pdf", "doc.pdf")).toBe("PDF");
    expect(attachmentKindLabel("other", "Makefile")).toBe("文件");
    expect(attachmentDownloadHref("id 1")).toBe("/api/notes/attachments/id%201");
    expect(attachmentInlineHref("id 1")).toBe("/api/notes/attachments/id%201?inline=1");
  });
});
