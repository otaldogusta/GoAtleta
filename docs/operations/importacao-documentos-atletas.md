# Importação de documentos de atletas

Em **Atletas → Exportar e sincronizar → Importar alunos**, a planilha da Rede pode usar as colunas **Nome do Atleta**, **Data de Nascimento**, **RG** ou **CPF/RG do atleta**, **Nome do Responsável** e **CPF do Responsável**. Guarde os documentos como texto na planilha para preservar os zeros à esquerda.

O modo documental preenche fichas existentes da organização. Uma coluna mista aceita CPF do atleta com os dois dígitos verificadores e RG com formato reconhecido. Um CPF inválido de onze dígitos, uma possível perda de zero inicial ou uma divergência de identidade aparece na revisão. O CPF do responsável tem coluna própria e depende da correspondência do responsável na ficha.

Confira a prévia antes de aplicar. As linhas em revisão ficam pendentes. Uma mudança de organização, arquivo ou correspondências exige nova prévia. A autorização e a revalidação acontecem no servidor. O histórico da operação registra a decisão e os campos afetados, sem números de documentos.

O [classificador](../../supabase/functions/students-import/engine/documents.ts) e a [operação transacional](../../supabase/migrations/20261128174000_reconcile_student_import_documents.sql) definem o contrato. Para verificar com dados fictícios, execute `deno test --no-lock supabase/functions/students-import/engine/documents_test.ts` e `node scripts/validation/student-import-documents-sql.mjs`.
