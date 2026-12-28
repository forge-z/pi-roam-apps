// Sparse concept vectors. Deliberately narrow: no network or embedding index.
const groups = [
  "database databases banco bancos dados postgres postgresql mysql mariadb sqlite sql",
  "deploy deployment deployments publicar publicacao implantacao implantar release lancamento",
  "testing tests test testes teste testar verificacao validation validar",
  "backup backups restore restaurar restauracao recuperar recovery copia",
  "documentation docs readme documentacao documentar",
  "dependencies dependency dependencias pacotes packages npm pnpm yarn",
  "versioning versionamento git commits commit branches branch",
  "docker containers container conteiner conteineres",
  "workflow procedure procedimento roteiro rotina checklist etapas passos steps",
  "notifications alerts notificacoes avisos alertas",
  "decision decisions decisoes decisao decided decidimos",
  "migration migrations migracao migracoes migrar migramos migrate migrated",
  "performance speed desempenho velocidade latencia latency",
  "rollback reverter reversao desfazer revert",
  "authentication autenticacao login autenticar",
  "build builds compilation compilacao compilar",
  "security seguranca safety protecao protection",
  "monitoring monitoramento metrics metricas observability observabilidade",
  "permissions permission permissoes permissao acesso access grants",
  "storage armazenamento persistencia persistence",
  "cache caching invalidation invalidacao",
  "search busca pesquisa retrieval recuperacao",
  "errors erros failures falhas exceptions excecoes",
  "queue queues fila filas enfileiramento",
];
const vocabulary = new Map(
  groups.flatMap((group, i) => group.split(" ").map((w) => [w, i] as const)),
);
export const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function concepts(text: string) {
  const terms = fold(text).match(/[a-z0-9]+/g) ?? [];
  return new Set(
    terms.flatMap((t) => (vocabulary.has(t) ? [vocabulary.get(t)!] : [])),
  );
}
export function common<T>(a: Set<T>, b: Set<T>) {
  if (a.size > b.size) [a, b] = [b, a];
  let total = 0;
  for (const t of a) if (b.has(t)) total++;
  return total;
}
export function similarity(query: Set<number>, text: string) {
  if (!query.size) return 0;
  const terms = concepts(text);
  const shared = common(query, terms);
  return shared ? shared / Math.sqrt(query.size * terms.size) : 0;
}
