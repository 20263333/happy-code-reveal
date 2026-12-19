import { lazy, Suspense } from "react";
import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { isTemplateKind } from "@/lib/contract-template-kinds";

// The Word-style editor needs the browser, so it loads only there and only on this page.
const ContractTemplateEditor = lazy(() => import("@/components/contract-template-editor"));

const TITLE = "Таҳрири шаблони шартнома — Binosoz.tj";
const DESCRIPTION = "Таҳрири шаблони Word-и шартнома ва чек дар дохили барнома.";

export const Route = createFileRoute("/_app/contracts_/editor/$kind")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TemplateEditorPage,
});

function Waiting() {
  return (
    <div className="flex h-[60dvh] items-center justify-center text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
    </div>
  );
}

function TemplateEditorPage() {
  const { kind } = Route.useParams();
  const { tr } = useT();
  const { isOwner, isDirector, companyId, loading } = useAuth();

  if (!isTemplateKind(kind)) {
    return (
      <div className="space-y-3">
        <p className="text-sm">{tr("Чунин шаблон вуҷуд надорад.")}</p>
        <Button asChild size="sm" variant="outline">
          <Link to="/contracts">{tr("Ба шаблонҳо")}</Link>
        </Button>
      </div>
    );
  }
  if (loading || !companyId) return <Waiting />;

  return (
    <ClientOnly fallback={<Waiting />}>
      <Suspense fallback={<Waiting />}>
        <ContractTemplateEditor kind={kind} companyId={companyId} canEdit={isOwner && !isDirector} />
      </Suspense>
    </ClientOnly>
  );
}
