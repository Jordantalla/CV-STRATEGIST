import { FileUp } from "lucide-react";
import { useState } from "react";
import { hrefOf } from "../../app/routing";
import { assessText, paragraphsFromLines, type ImportedParagraph, type ImportWarning } from "../../core/import/assess";
import { parseCv, type ImportProposal } from "../../core/import/parse";
import type { ProfileData } from "../../core/profile/gaps";
import { importMessage, userMessage } from "../../lib/errors";
import { cvImport, type ProfileImportResult } from "../../lib/ipc";
import { loadPdfJs } from "../../lib/pdf/browser";
import { extractPdfText, pdfErrorCode } from "../../lib/pdf/extract";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { PageBody, PageHeader, Section } from "../../ui/Layout";
import { Notice } from "../../ui/Notice";
import { loadProfileData } from "../profile/profileData";
import { ImportReview } from "./ImportReview";
import { initialReview, toImportInput, type ReviewState } from "./review";

interface FileInfo {
  fileName: string;
  format: string;
  size: number;
  pages: number | null;
  paragraphs: number;
  warnings: ImportWarning[];
}

interface Review {
  file: FileInfo;
  proposal: ImportProposal;
  current: ProfileData;
  initial: ReviewState;
}

type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string }
  /** Aucun élément reconnu : rien à revoir. */
  | { kind: "empty"; file: FileInfo }
  | { kind: "review"; review: Review; saving: boolean; error: string | null }
  | { kind: "saved"; file: FileInfo; result: ProfileImportResult };

const WARNINGS: Record<ImportWarning, string> = {
  no_text:
    "Aucun texte n'a été trouvé : ce document est probablement scanné ou composé d'images. La reconnaissance de texte (OCR) n'est pas encore disponible ; importez plutôt la version Word ou un PDF exporté depuis votre traitement de texte.",
  little_text: "Très peu de texte a été trouvé : une partie du CV est peut-être en image et ne pourra pas être analysée.",
};

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;

const hasContent = (p: ImportProposal) =>
  [p.experiences, p.education, p.certifications, p.projects, p.skills, p.languages].some((l) => l.length > 0) ||
  Boolean(p.identity.firstName || p.identity.lastName || Object.keys(p.identity.contacts).length > 0);

/**
 * Page « Importer un CV » (§4.2) : lecture d'un CV existant sur cet
 * ordinateur, analyse, puis revue de chaque élément proposé. Rien n'est
 * enregistré sans validation explicite ; l'enregistrement se fait en une
 * seule transaction et ne remplace aucune donnée déjà présente (D-026).
 */
export function ImportPage() {
  const [state, setState] = useState<State>({ kind: "idle" });
  /** Confirmation avant de perdre une revue en cours : abandon, ou import d'un autre fichier. */
  const [confirm, setConfirm] = useState<"cancel" | "other" | null>(null);
  const busy = state.kind === "running" || (state.kind === "review" && state.saving);

  async function run(confirmed = false) {
    if (busy) return;
    if (state.kind === "review" && !confirmed) {
      setConfirm("other");
      return;
    }
    setConfirm(null);
    setState({ kind: "running" });
    try {
      const picked = await cvImport.pick();
      if (picked.kind === "cancelled") {
        setState({ kind: "cancelled" });
        return;
      }
      let paragraphs: ImportedParagraph[];
      let pages: number | null = null;
      let format: string;
      if (picked.kind === "pdf") {
        const [bytes, pdfjs] = await Promise.all([cvImport.pdfBytes(), loadPdfJs()]);
        let extracted;
        try {
          // Ordre de lecture tenant compte des colonnes (colonne latérale).
          extracted = await extractPdfText(pdfjs, bytes, { layout: true });
        } catch (error) {
          console.error("Lecture du PDF importé échouée", error);
          setState({ kind: "error", message: importMessage(pdfErrorCode(error)) });
          return;
        }
        pages = extracted.length;
        paragraphs = extracted.flatMap((p) => paragraphsFromLines(p.text));
        format = "PDF";
      } else {
        paragraphs = picked.paragraphs;
        format = picked.kind === "docx" ? "Word (.docx)" : `Texte (${picked.encoding})`;
      }
      const file: FileInfo = {
        fileName: picked.fileName,
        format,
        size: picked.size,
        pages,
        paragraphs: paragraphs.length,
        warnings: assessText(paragraphs.map((p) => p.text), pages ?? 1),
      };
      const proposal = parseCv(paragraphs);
      if (!hasContent(proposal)) {
        setState({ kind: "empty", file });
        return;
      }
      const current = await loadProfileData();
      setState({ kind: "review", review: { file, proposal, current, initial: initialReview(proposal, current) }, saving: false, error: null });
    } catch (error) {
      setState({ kind: "error", message: userMessage(error) });
    }
  }

  async function save(review: Review, reviewed: ReviewState) {
    setState({ kind: "review", review: { ...review, initial: reviewed }, saving: true, error: null });
    try {
      const result = await cvImport.save(toImportInput(reviewed));
      setState({ kind: "saved", file: review.file, result });
    } catch (error) {
      // La revue est conservée telle quelle : l'utilisateur corrige et réessaie.
      setState({ kind: "review", review: { ...review, initial: reviewed }, saving: false, error: userMessage(error) });
    }
  }


  return (
    <>
      <PageHeader
        title="Importer un CV"
        description="Reprenez le contenu d'un CV existant pour remplir votre profil. Le fichier est lu sur cet ordinateur uniquement ; vous validez chaque élément avant tout enregistrement."
      />
      <PageBody>
        <Section id="import" title="Import d'un CV existant" description="Formats acceptés : PDF, Word (.docx) ou texte (.txt), 10 Mo au plus.">
          <Button
            variant={state.kind === "review" ? "secondary" : "primary"}
            onClick={() => void run()}
            loading={state.kind === "running"}
            loadingLabel="Lecture et analyse…"
            disabled={busy}
            icon={<FileUp aria-hidden="true" className="size-4" />}
          >
            {state.kind === "review" ? "Importer un autre CV…" : "Importer un CV…"}
          </Button>

          <div aria-live="polite" className="mt-4 flex flex-col gap-2">
            {state.kind === "cancelled" && <p className="text-ink-muted">Import annulé.</p>}
            {state.kind === "error" && (
              <Notice tone="danger" variant="block">
                {state.message}
              </Notice>
            )}
            {(state.kind === "empty" || state.kind === "review") && <FileSummary file={state.kind === "empty" ? state.file : state.review.file} />}
            {state.kind === "empty" && (
              <Notice tone="warning" variant="block">
                Aucun élément de CV n'a été reconnu dans ce document (rubriques, coordonnées, dates). Vérifiez qu'il s'agit bien d'un CV, ou saisissez votre profil
                à la main depuis la rubrique « Mon profil ».
              </Notice>
            )}
            {state.kind === "saved" && <SavedSummary result={state.result} fileName={state.file.fileName} />}
          </div>
        </Section>

        {state.kind === "review" && (
          <div className="mt-6">
            {state.error && (
              <Notice tone="danger" variant="block" role="alert" className="mb-4">
                {state.error}
              </Notice>
            )}
            <ImportReview
              key={state.review.file.fileName + state.review.file.size}
              initial={state.review.initial}
              current={state.review.current}
              ignored={state.review.proposal.ignored}
              unclassified={state.review.proposal.unclassified}
              saving={state.saving}
              onSave={(reviewed) => void save(state.review, reviewed)}
              onCancel={() => setConfirm("cancel")}
            />
          </div>
        )}
        {confirm && (
          <Dialog
            title={confirm === "cancel" ? "Abandonner l'import ?" : "Importer un autre CV ?"}
            onCancel={() => setConfirm(null)}
            actions={
              <>
                <Button variant="secondary" onClick={() => setConfirm(null)} autoFocus>
                  Continuer la revue
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    if (confirm === "other") void run(true);
                    else {
                      setConfirm(null);
                      setState({ kind: "idle" });
                    }
                  }}
                >
                  {confirm === "cancel" ? "Abandonner l'import" : "Abandonner et choisir un fichier"}
                </Button>
              </>
            }
          >
            Les éléments revus sur cet écran seront perdus. Votre profil n'est pas modifié.
          </Dialog>
        )}
      </PageBody>
    </>
  );
}

function FileSummary({ file }: { file: FileInfo }) {
  return (
    <>
      <p className="font-semibold">
        {file.fileName} — {file.format}, {formatSize(file.size)}
        {file.pages !== null && `, ${file.pages} page(s)`}
      </p>
      <p className="text-sm text-ink-muted">{file.paragraphs} paragraphe(s) lu(s).</p>
      {file.warnings.map((w) => (
        <Notice key={w} tone="warning" variant="block">
          {WARNINGS[w]}
        </Notice>
      ))}
    </>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

function SavedSummary({ result, fileName }: { result: ProfileImportResult; fileName: string }) {
  const added = [
    result.experiences && plural(result.experiences, "expérience", "expériences"),
    result.education && plural(result.education, "formation", "formations"),
    result.certifications && plural(result.certifications, "certification", "certifications"),
    result.projects && plural(result.projects, "projet", "projets"),
    result.skills && plural(result.skills, "compétence", "compétences"),
    result.languages && plural(result.languages, "langue", "langues"),
  ].filter(Boolean);
  return (
    <Notice tone="success" variant="block" role="status">
      <p className="font-semibold">Import de « {fileName} » enregistré dans votre profil.</p>
      <ul className="mt-1 list-disc pl-5">
        <li>{added.length > 0 ? `Ajouté : ${added.join(", ")}.` : "Aucune entrée ajoutée."}</li>
        {result.identityFields > 0 && <li>{plural(result.identityFields, "champ d'identité ou de coordonnées rempli", "champs d'identité ou de coordonnées remplis")}.</li>}
        {result.identityKept > 0 && <li>{plural(result.identityKept, "valeur déjà présente conservée", "valeurs déjà présentes conservées")} (non remplacée{result.identityKept > 1 ? "s" : ""}).</li>}
        {result.skipped.length > 0 && <li>Déjà dans votre profil, non ajouté : {result.skipped.join(", ")}.</li>}
      </ul>
      <p className="mt-2">
        Complétez maintenant les détails (justificatifs des compétences, type des missions) depuis{" "}
        <a className="underline" href={hrefOf("profil")}>
          Mon profil
        </a>
        .
      </p>
    </Notice>
  );
}
