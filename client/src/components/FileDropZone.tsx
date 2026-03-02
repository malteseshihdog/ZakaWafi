import { useState, useRef, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Upload,
  FileImage,
  FileCode2,
  FileText,
  Loader2,
  Sparkles,
  ShieldCheck,
  X,
  Eye,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface AnalysisResult {
  type: string;
  summary: string;
  projectIdea?: string;
  techStack?: string[];
  improvements?: string[];
  securityIssues?: string[];
  extractedText?: string;
}

interface FileDropZoneProps {
  onBuildFromFile?: (idea: string, techStack: string[]) => void;
}

function getFileIcon(type: string) {
  if (type.startsWith("image/")) return FileImage;
  if (/\.(js|ts|tsx|jsx|py|dart|java|go|rs|rb|php)$/.test(type)) return FileCode2;
  return FileText;
}

export function FileDropZone({ onBuildFromFile }: FileDropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"build" | "audit">("build");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      setFile(droppedFile);
      setResult(null);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => setIsDragging(false), []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      setResult(null);
    }
  }, []);

  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);
      const resp = await fetch("/api/ai/analyze-file", { method: "POST", body: formData, credentials: "include" });
      if (!resp.ok) throw new Error("Analysis failed");
      const data = await resp.json();
      setResult(data);
    } catch (err: any) {
      toast({ title: "Analysis Error", description: err.message, variant: "destructive" });
    } finally {
      setAnalyzing(false);
    }
  };

  const clear = () => {
    setFile(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const FileIcon = file ? getFileIcon(file.name) : Upload;

  return (
    <Card
      className={cn(
        "relative overflow-hidden border-dashed border-2 transition-all duration-300",
        isDragging
          ? "border-cyan-400 bg-cyan-400/5 shadow-[0_0_30px_rgba(0,255,255,0.1)]"
          : "border-white/10 bg-white/[0.02] hover:border-white/20"
      )}
      data-testid="file-drop-zone"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <input ref={inputRef} type="file" className="hidden" onChange={handleFileSelect} data-testid="file-input" />

      {!file ? (
        <button
          className="w-full p-8 flex flex-col items-center gap-3 cursor-pointer"
          onClick={() => inputRef.current?.click()}
          data-testid="file-drop-trigger"
        >
          <div className={cn(
            "w-14 h-14 rounded-xl flex items-center justify-center transition-colors",
            isDragging ? "bg-cyan-400/20 text-cyan-400" : "bg-white/5 text-muted-foreground"
          )}>
            <Upload className="w-7 h-7" />
          </div>
          <div className="text-center">
            <p className="font-medium text-sm">Drop files here or click to browse</p>
            <p className="text-xs text-muted-foreground mt-1">Images, code files, PDFs — Gemini Vision will analyze them</p>
          </div>
          <div className="flex gap-2 mt-1">
            <Badge variant="outline" className="text-[10px] border-white/10">.png .jpg .svg</Badge>
            <Badge variant="outline" className="text-[10px] border-white/10">.js .ts .py .dart</Badge>
            <Badge variant="outline" className="text-[10px] border-white/10">.pdf .txt .md</Badge>
          </div>
        </button>
      ) : (
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center">
                <FileIcon className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <p className="text-sm font-medium truncate max-w-[200px]" data-testid="file-name">{file.name}</p>
                <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={clear} className="h-7 w-7" data-testid="file-clear">
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === "build" ? "default" : "outline"}
              onClick={() => setMode("build")}
              className={cn("flex-1 text-xs", mode === "build" && "bg-cyan-500 hover:bg-cyan-600 text-black")}
              data-testid="mode-build"
            >
              <Sparkles className="w-3 h-3 mr-1" /> Build From File
            </Button>
            <Button
              size="sm"
              variant={mode === "audit" ? "default" : "outline"}
              onClick={() => setMode("audit")}
              className={cn("flex-1 text-xs", mode === "audit" && "bg-violet-500 hover:bg-violet-600 text-white")}
              data-testid="mode-audit"
            >
              <ShieldCheck className="w-3 h-3 mr-1" /> Audit & Improve
            </Button>
          </div>

          <Button
            onClick={analyze}
            disabled={analyzing}
            className="w-full bg-gradient-to-r from-cyan-500 to-violet-500 hover:from-cyan-600 hover:to-violet-600 text-white"
            data-testid="analyze-button"
          >
            {analyzing ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Analyzing with Gemini Vision…</>
            ) : (
              <><Eye className="w-4 h-4 mr-2" /> Analyze File</>
            )}
          </Button>

          {result && (
            <div className="space-y-3 pt-2 border-t border-white/10" data-testid="analysis-result">
              <div className="flex items-center gap-2">
                <Badge className="bg-cyan-500/20 text-cyan-400 border-0 text-[10px]">{result.type}</Badge>
                <p className="text-xs text-muted-foreground flex-1">{result.summary}</p>
              </div>

              {result.projectIdea && (
                <div className="rounded-lg bg-white/[0.03] p-3">
                  <p className="text-xs font-medium text-cyan-400 mb-1">Project Idea</p>
                  <p className="text-xs text-muted-foreground">{result.projectIdea}</p>
                  {result.techStack && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {result.techStack.map(t => (
                        <Badge key={t} variant="outline" className="text-[10px] border-white/10">{t}</Badge>
                      ))}
                    </div>
                  )}
                  {onBuildFromFile && (
                    <Button
                      size="sm"
                      className="mt-3 w-full bg-cyan-500 hover:bg-cyan-600 text-black text-xs"
                      onClick={() => onBuildFromFile(result.projectIdea!, result.techStack || [])}
                      data-testid="build-from-analysis"
                    >
                      <Sparkles className="w-3 h-3 mr-1" /> Build This App
                    </Button>
                  )}
                </div>
              )}

              {result.improvements && result.improvements.length > 0 && (
                <div className="rounded-lg bg-white/[0.03] p-3">
                  <p className="text-xs font-medium text-violet-400 mb-2">
                    <Wrench className="w-3 h-3 inline mr-1" /> Improvements
                  </p>
                  {result.improvements.map((imp, i) => (
                    <p key={i} className="text-xs text-muted-foreground flex items-start gap-1.5 mb-1">
                      <span className="text-violet-400 mt-0.5">•</span> {imp}
                    </p>
                  ))}
                </div>
              )}

              {result.securityIssues && result.securityIssues.length > 0 && (
                <div className="rounded-lg bg-red-500/5 border border-red-500/20 p-3">
                  <p className="text-xs font-medium text-red-400 mb-2">
                    <ShieldCheck className="w-3 h-3 inline mr-1" /> Security Issues
                  </p>
                  {result.securityIssues.map((issue, i) => (
                    <p key={i} className="text-xs text-red-300/80 flex items-start gap-1.5 mb-1">
                      <span className="text-red-400 mt-0.5">⚠</span> {issue}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
