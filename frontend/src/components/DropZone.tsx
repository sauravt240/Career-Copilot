import React, { useState, useRef, type DragEvent, type ChangeEvent } from "react";
import { UploadCloud, CheckCircle2, AlertCircle, X, Loader2 } from "lucide-react";
import { parseFileToText } from "../utils/fileParser";

interface DropZoneProps {
  label: string;
  accentColor: string; // e.g. "#6366f1" or "#22d3ee"
  onFileParsed: (text: string, fileName: string) => void;
  currentFileName?: string;
  onClearFile?: () => void;
  disabled?: boolean;
}

export const DropZone: React.FC<DropZoneProps> = ({
  label,
  accentColor,
  onFileParsed,
  currentFileName,
  onClearFile,
  disabled = false,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const processFile = async (file: File) => {
    if (disabled) return;
    setErrorMessage(null);
    setIsParsing(true);

    try {
      const text = await parseFileToText(file);
      onFileParsed(text, file.name);
    } catch (err: any) {
      console.error("Error parsing uploaded file:", err);
      setErrorMessage(err.message || "Failed to extract text from file");
    } finally {
      setIsParsing(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (disabled) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      await processFile(file);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      await processFile(file);
      // Reset input value so re-uploading the same file works
      e.target.value = "";
    }
  };

  const triggerBrowse = () => {
    if (!disabled && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <div style={{ position: "relative", width: "100%", marginBottom: 10 }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.doc,.txt,.md,.json"
        style={{ display: "none" }}
        onChange={handleFileChange}
        disabled={disabled}
      />

      {/* Main interactive drop card */}
      <div
        onClick={triggerBrowse}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`interactive-dropzone ${isDragOver ? "drag-over" : ""}`}
        style={{
          borderRadius: 14,
          padding: currentFileName ? "10px 14px" : "14px 16px",
          background: isDragOver
            ? `radial-gradient(ellipse at center, ${accentColor}25 0%, rgba(15, 23, 42, 0.85) 100%)`
            : "rgba(15, 23, 42, 0.45)",
          border: `1.5px dashed ${isDragOver ? accentColor : "rgba(255, 255, 255, 0.12)"}`,
          boxShadow: isDragOver
            ? `0 0 25px ${accentColor}40, inset 0 0 15px ${accentColor}20`
            : "0 2px 8px rgba(0,0,0,0.2)",
          cursor: disabled ? "not-allowed" : "pointer",
          transition: "all 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Animated background glow wave when dragging over */}
        {isDragOver && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(90deg, transparent, ${accentColor}20, transparent)`,
              animation: "dropzoneShimmer 1.5s infinite linear",
              pointerEvents: "none",
            }}
          />
        )}

        {/* Content area */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, zIndex: 1 }}>
          {/* Animated Icon Avatar */}
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: currentFileName
                ? "rgba(16, 185, 129, 0.15)"
                : isDragOver
                  ? `${accentColor}30`
                  : `${accentColor}15`,
              border: `1px solid ${currentFileName
                ? "rgba(16, 185, 129, 0.35)"
                : isDragOver
                  ? `${accentColor}60`
                  : `${accentColor}25`
                }`,
              color: currentFileName ? "#10b981" : accentColor,
              flexShrink: 0,
              transition: "transform 0.25s ease, background-color 0.25s ease",
              transform: isDragOver ? "scale(1.1) translateY(-2px)" : "none",
            }}
          >
            {isParsing ? (
              <Loader2 size={18} className="animate-spin" />
            ) : currentFileName ? (
              <CheckCircle2 size={18} className="dropzone-pop-in" />
            ) : (
              <UploadCloud
                size={18}
                className={isDragOver ? "dropzone-icon-bounce" : "dropzone-icon-float"}
              />
            )}
          </div>

          {/* Text descriptions */}
          <div style={{ minWidth: 0 }}>
            {currentFileName ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontFamily: "'Outfit', sans-serif",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "#f8fafc",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: 240,
                  }}
                  title={currentFileName}
                >
                  {currentFileName}
                </span>
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 10.5,
                    padding: "2px 7px",
                    borderRadius: 9999,
                    background: "rgba(16, 185, 129, 0.15)",
                    border: "1px solid rgba(16, 185, 129, 0.3)",
                    color: "#34d399",
                    fontWeight: 600,
                  }}
                >
                  Uploaded & Parsed
                </span>
              </div>
            ) : isDragOver ? (
              <div>
                <p
                  style={{
                    fontFamily: "'Outfit', sans-serif",
                    fontWeight: 700,
                    fontSize: 13.5,
                    color: accentColor,
                    margin: 0,
                  }}
                >
                  Drop file to extract {label}
                </p>
                <p
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 11.5,
                    color: "#94a3b8",
                    margin: 0,
                  }}
                >
                  Release to instantly auto-fill text
                </p>
              </div>
            ) : (
              <div>
                <p
                  style={{
                    fontFamily: "'Outfit', sans-serif",
                    fontWeight: 600,
                    fontSize: 13,
                    color: "#e2e8f0",
                    margin: 0,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>Drop {label} file here</span>
                  <span style={{ color: "#64748b", fontWeight: 400 }}>or</span>
                  <span
                    style={{
                      color: accentColor,
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                    }}
                  >
                    browse
                  </span>
                </p>
                <p
                  style={{
                    fontFamily: "'Inter', sans-serif",
                    fontSize: 11,
                    color: "#64748b",
                    margin: "2px 0 0 0",
                  }}
                >
                  Supports PDF, DOCX, TXT or Markdown
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right side actions / format tags */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, zIndex: 1, flexShrink: 0 }}>
          {currentFileName && onClearFile ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearFile();
              }}
              title="Remove file"
              style={{
                background: "rgba(244, 63, 94, 0.12)",
                border: "1px solid rgba(244, 63, 94, 0.25)",
                color: "#fb7185",
                borderRadius: 8,
                padding: "5px 8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                fontFamily: "'Inter', sans-serif",
                fontWeight: 500,
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(244, 63, 94, 0.25)";
                e.currentTarget.style.color = "#fda4af";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(244, 63, 94, 0.12)";
                e.currentTarget.style.color = "#fb7185";
              }}
            >
              <X size={12} />
              <span>Clear</span>
            </button>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {["PDF", "DOCX", "TXT"].map((ext) => (
                <span
                  key={ext}
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 9.5,
                    fontWeight: 600,
                    padding: "2px 5px",
                    borderRadius: 4,
                    background: "rgba(255, 255, 255, 0.05)",
                    border: "1px solid rgba(255, 255, 255, 0.08)",
                    color: "#94a3b8",
                  }}
                >
                  {ext}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Error feedback notice */}
      {errorMessage && (
        <div
          style={{
            marginTop: 6,
            padding: "6px 12px",
            borderRadius: 8,
            background: "rgba(244, 63, 94, 0.12)",
            border: "1px solid rgba(244, 63, 94, 0.3)",
            display: "flex",
            alignItems: "center",
            gap: 6,
            color: "#fca5a5",
            fontSize: 11.5,
            fontFamily: "'Inter', sans-serif",
            animation: "dropzoneShake 0.4s ease-in-out",
          }}
        >
          <AlertCircle size={14} color="#f43f5e" />
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              color: "#fca5a5",
              cursor: "pointer",
            }}
          >
            <X size={12} />
          </button>
        </div>
      )}
    </div>
  );
};
