import { AlertCircle, ArrowRight, AtSign, ClipboardPaste, FileText, UploadCloud } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { validateChesscomUsernameClient } from '@/lib/api/chesscom';
import { cn } from '@/lib/utils';
import { MAX_PGN_CHARS, readPgnFile, savePgnDraft } from '@/features/pgn/draft';

type EntryMode = 'chesscom' | 'upload' | 'paste';

export function QuickAnalysis({ className, defaultMode = 'chesscom' }: { className?: string; defaultMode?: EntryMode }) {
  const navigate = useNavigate();
  const [mode, setMode] = React.useState<EntryMode>(defaultMode);
  const [username, setUsername] = React.useState('');
  const [pgnText, setPgnText] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const clearError = () => setError(null);

  const submitUsername = (event: React.FormEvent) => {
    event.preventDefault();
    const validation = validateChesscomUsernameClient(username);
    if (validation) {
      setError(validation);
      return;
    }
    navigate(`/analyze?mode=chesscom&username=${encodeURIComponent(username.trim().replace(/^@/, ''))}`);
  };

  const submitPgnText = (event: React.FormEvent) => {
    event.preventDefault();
    const text = pgnText.trim();
    if (!text) {
      setError('Paste a PGN game or a multi-game PGN file first.');
      return;
    }
    if (text.length > MAX_PGN_CHARS) {
      setError('That PGN is too large to process comfortably in a browser tab.');
      return;
    }
    if (!savePgnDraft(text)) {
      setError('Your browser blocked temporary storage. Open the analyzer and paste the PGN there instead.');
      return;
    }
    navigate('/analyze?mode=paste&import=1');
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      const text = await readPgnFile(file);
      if (!savePgnDraft(text)) {
        setError('Your browser blocked temporary storage. Open the analyzer and upload the file there instead.');
        return;
      }
      navigate('/analyze?mode=upload&import=1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That file could not be read.');
    } finally {
      setReading(false);
    }
  };

  return (
    <div className={cn('rounded-[1.6rem] border border-border/70 bg-card/95 p-2.5 shadow-lift backdrop-blur-sm sm:p-3', className)}>
      <Tabs value={mode} onValueChange={(value) => { setMode(value as EntryMode); clearError(); }}>
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-2xl bg-secondary/75 p-1.5">
          <TabsTrigger value="chesscom" className="h-10 rounded-xl px-2 text-[0.8rem] sm:text-sm">
            <AtSign className="hidden sm:block" />
            Chess.com
          </TabsTrigger>
          <TabsTrigger value="upload" className="h-10 rounded-xl px-2 text-[0.8rem] sm:text-sm">
            <UploadCloud className="hidden sm:block" />
            Upload PGN
          </TabsTrigger>
          <TabsTrigger value="paste" className="h-10 rounded-xl px-2 text-[0.8rem] sm:text-sm">
            <ClipboardPaste className="hidden sm:block" />
            Paste PGN
          </TabsTrigger>
        </TabsList>

        <div className="px-1.5 pb-1 pt-3.5 sm:px-2.5 sm:pb-2">
          <TabsContent value="chesscom" className="mt-0">
            <form onSubmit={submitUsername} className="flex flex-col gap-2.5 sm:flex-row" noValidate>
              <div className="relative flex-1">
                <AtSign className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    clearError();
                  }}
                  placeholder="Enter your Chess.com username"
                  aria-label="Chess.com username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-12 rounded-xl pl-10 text-[0.95rem]"
                />
              </div>
              <Button type="submit" size="lg" className="h-12 shrink-0 px-5">
                Find my games
                <ArrowRight className="size-4" />
              </Button>
            </form>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
              <FileText className="size-3.5 shrink-0 text-primary" />
              We fetch your public games through the official Chess.com API. Nothing is analyzed on a server.
            </p>
          </TabsContent>

          <TabsContent value="upload" className="mt-0">
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                void handleFile(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                'group flex min-h-[116px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-elevated/60 px-4 py-4 text-center transition-all hover:border-primary/50 hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                dragOver && 'border-primary bg-primary/8',
              )}
              aria-label="Upload a PGN file"
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform group-hover:-translate-y-0.5">
                <UploadCloud className="size-[18px]" />
              </span>
              <span className="text-sm font-semibold text-foreground">
                {reading ? 'Reading your PGN…' : dragOver ? 'Drop the PGN to import' : 'Drop a .pgn file here, or click to browse'}
              </span>
              <span className="text-xs text-muted-foreground">Single games and multi-game collections up to 5 MB</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pgn,application/x-chess-pgn,text/plain"
                className="sr-only"
                tabIndex={-1}
                onChange={(event) => {
                  void handleFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
          </TabsContent>

          <TabsContent value="paste" className="mt-0">
            <form onSubmit={submitPgnText} className="space-y-2.5">
              <Textarea
                value={pgnText}
                onChange={(event) => {
                  setPgnText(event.target.value);
                  clearError();
                }}
                placeholder={'[Event "Club Championship"]\n[White "You"]\n[Black "Opponent"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *'}
                aria-label="PGN notation"
                spellCheck={false}
                className="min-h-[112px] resize-y font-mono text-xs leading-relaxed"
              />
              <Button type="submit" size="lg" className="h-11 w-full">
                Import and review
                <ArrowRight className="size-4" />
              </Button>
            </form>
          </TabsContent>

          {error && (
            <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </Tabs>

      <div className="flex flex-col items-center justify-between gap-1 border-t border-border/70 px-3 pb-1 pt-3 text-xs text-muted-foreground sm:flex-row sm:px-4">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-primary" />
          No account required · Analyzed locally
        </span>
        <button
          type="button"
          onClick={() => navigate('/analyze?mode=fen')}
          className="font-semibold text-primary underline-offset-4 transition-colors hover:underline"
        >
          Or analyze a FEN position →
        </button>
      </div>
    </div>
  );
}
