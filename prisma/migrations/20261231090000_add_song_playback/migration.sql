-- Playback do repertório (PR: upload/download de playbacks): um arquivo de
-- áudio por cifra, guardado nos campos playback* de RepertoireSong. Excluir
-- a cifra definitivamente não deixa registro órfão (os campos morrem com a
-- linha); o arquivo hospedado é removido best-effort pela rota da API.
ALTER TABLE "RepertoireSong" ADD COLUMN "playbackUrl" TEXT,
ADD COLUMN "playbackName" TEXT,
ADD COLUMN "playbackSizeBytes" INTEGER;
