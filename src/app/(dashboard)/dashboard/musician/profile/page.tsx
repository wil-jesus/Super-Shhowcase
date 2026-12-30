

"use client";

import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { BackButton } from "@/components/layout/BackButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { Avatar } from "@/components/ui/Avatar";
import { YouTubeModal } from "@/components/musician/YouTubeModal";
import { useSkills } from "@/lib/hooks/use-musicians";

interface MusicianProfile {
  id: string;
  stageName: string;
  bio: string | null;
  photoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  serviceRadiusKm: number;
  priceMin: number | null;
  priceMax: number | null;
  youtubeUrl: string | null;
  instagramUrl: string | null;
  whatsappUrl: string | null;
  websiteUrl: string | null;
  spotifyUrl: string | null;
  skills: { id: string; name: string }[];
  genres: { id: string; name: string }[];
}

interface PortfolioMedia {
  id: string;
  type: "IMAGE" | "VIDEO" | "AUDIO";
  url: string;
}

type MediaType = "IMAGE" | "VIDEO" | "AUDIO";
type UploadStatus = "queued" | "uploading" | "success" | "error";

interface UploadItem {
  id: string;
  file: File;
  type: MediaType;
  status: UploadStatus;
  progress: number;
  error?: string;
}

interface UploadResponse {
  error?: string;
  results?: Array<{
    index: number;
    media?: PortfolioMedia;
    error?: string;
  }>;
}

const ACCEPT_BY_TYPE: Record<MediaType, string> = {
  IMAGE: "image/jpeg,image/png,image/webp",
  VIDEO: "video/mp4,video/webm",
  AUDIO: "audio/mpeg,audio/wav",
};

export default function EditMusicianProfilePage() {
  const { skills, isLoading: skillsLoading } = useSkills();
  const { mutate } = useSWRConfig();
  const [genres, setGenres] = useState<{ id: string; name: string }[]>([]);
  const [genresLoading, setGenresLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [stageName, setStageName] = useState("");
  const [bio, setBio] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [radius, setRadius] = useState("50");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [spotifyUrl, setSpotifyUrl] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [photoUrl, setPhotoUrl] = useState("");
  const [musicianId, setMusicianId] = useState("");
  const [medias, setMedias] = useState<PortfolioMedia[]>([]);
  const [mediaType, setMediaType] = useState<MediaType>("VIDEO");
  const [uploadItems, setUploadItems] = useState<UploadItem[]>([]);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [mediaSuccess, setMediaSuccess] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [locating, setLocating] = useState(false);
  const uploadId = useRef(0);

  async function loadMedia(id: string) {
    const response = await fetch(`/api/musicians/${id}/media`);
    if (!response.ok) throw new Error("Não foi possível carregar as mídias do portfólio.");
    const json = await response.json();
    setMedias(Array.isArray(json?.data) ? json.data : []);
  }

  useEffect(() => {
    async function loadProfile() {
      try {
        const response = await fetch("/api/musicians/me");
        if (!response.ok) throw new Error("Falha ao carregar perfil");
        const data: MusicianProfile = await response.json();
        setStageName(data.stageName ?? "");
        setBio(data.bio ?? "");
        setPriceMin(data.priceMin?.toString() ?? "");
        setPriceMax(data.priceMax?.toString() ?? "");
        setRadius(data.serviceRadiusKm?.toString() ?? "50");
        setYoutubeUrl(data.youtubeUrl ?? "");
        setInstagramUrl(data.instagramUrl ?? "");
        setWhatsappUrl(data.whatsappUrl ?? "");
        setWebsiteUrl(data.websiteUrl ?? "");
        setSpotifyUrl(data.spotifyUrl ?? "");
        setLat(data.latitude?.toString() ?? "");
        setLng(data.longitude?.toString() ?? "");
        setSelectedSkills(data.skills?.map((skill) => skill.id) ?? []);
        setSelectedGenres(data.genres?.map((genre) => genre.id) ?? []);
        setPhotoUrl(data.photoUrl ?? "");
        setMusicianId(data.id ?? "");
        if (data.id) {
          try {
            await loadMedia(data.id);
          } catch (mediaLoadError) {
            setMediaError(
              mediaLoadError instanceof Error
                ? mediaLoadError.message
                : "Não foi possível carregar as mídias do portfólio.",
            );
          }
        }
      } catch {
        setError("Não foi possível carregar o perfil");
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, []);

  useEffect(() => {
    async function loadGenres() {
      try {
        const response = await fetch("/api/genres");
        if (!response.ok) return;
        const json = await response.json();
        setGenres(Array.isArray(json?.data) ? json.data : []);
      } catch {
        // sem gêneros disponíveis: a seção simplesmente fica vazia
      } finally {
        setGenresLoading(false);
      }
    }
    loadGenres();
  }, []);

  const toggleSkill = (skillId: string) => {
    setSelectedSkills((current) =>
      current.includes(skillId) ? current.filter((id) => id !== skillId) : [...current, skillId],
    );
  };

  const toggleGenre = (genreId: string) => {
    setSelectedGenres((current) =>
      current.includes(genreId) ? current.filter((id) => id !== genreId) : [...current, genreId],
    );
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setError("Seu navegador não suporta geolocalização");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude.toFixed(6));
        setLng(position.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setError("Não foi possível obter sua localização. Verifique a permissão do navegador.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  async function saveProfile(photoOverride?: string) {
    setError("");
    setSuccess(false);
    const response = await fetch("/api/musicians/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stageName,
        bio: bio || null,
        priceMin: priceMin ? Number(priceMin) : null,
        priceMax: priceMax ? Number(priceMax) : null,
        serviceRadiusKm: Number(radius),
        latitude: lat ? Number(lat) : null,
        longitude: lng ? Number(lng) : null,
        youtubeUrl: youtubeUrl.trim() || null,
        instagramUrl: instagramUrl.trim() || null,
        whatsappUrl: whatsappUrl.trim() || null,
        websiteUrl: websiteUrl.trim() || null,
        spotifyUrl: spotifyUrl.trim() || null,
        photoUrl: photoOverride ?? (photoUrl || null),
        skills: selectedSkills,
        genres: selectedGenres,
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(body?.error ?? "Erro ao salvar");
    }
    setYoutubeUrl(body?.musician?.youtubeUrl ?? "");
    setInstagramUrl(body?.musician?.instagramUrl ?? "");
    setWhatsappUrl(body?.musician?.whatsappUrl ?? "");
    setWebsiteUrl(body?.musician?.websiteUrl ?? "");
    setSpotifyUrl(body?.musician?.spotifyUrl ?? "");
    // Invalida o cache do perfil público: sem isso o SWR (revalidateOnFocus:
    // false) continuava mostrando preço/links antigos após o save.
    if (musicianId) await mutate(`/api/musicians/${musicianId}`);
    setSuccess(true);
  }

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await saveProfile();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const queueFiles = (files: File[]) => {
    if (files.length === 0) return;
    setUploadItems((current) => [
      ...current,
      ...files.map((file) => ({
        id: `upload-${uploadId.current++}`,
        file,
        type: file.type.startsWith("image/")
          ? "IMAGE"
          : file.type.startsWith("audio/")
            ? "AUDIO"
            : file.type.startsWith("video/")
              ? "VIDEO"
              : mediaType,
        status: "queued" as const,
        progress: 0,
      })),
    ]);
    setMediaError("");
    setMediaSuccess("");
  };

  const handleMediaUpload = async () => {
    setMediaSuccess("");
    const queued = uploadItems.filter((item) => item.status === "queued");
    if (queued.length === 0) {
      setMediaError("Adicione ao menos um arquivo ao portfólio.");
      return;
    }
    if (!musicianId) {
      setMediaError("Perfil ainda não carregado. Recarregue a página e tente de novo.");
      return;
    }

    setMediaBusy(true);
    setMediaError("");
    const queuedIds = new Set(queued.map(({ id }) => id));
    setUploadItems((current) =>
      current.map((item) =>
        queuedIds.has(item.id) ? { ...item, status: "uploading", progress: 0, error: undefined } : item,
      ),
    );

    try {
      const formData = new FormData();
      queued.forEach(({ file, type }) => {
        formData.append("file", file);
        formData.append("type", type);
      });

      const result = await new Promise<{ status: number; body: UploadResponse | null }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", `/api/musicians/${musicianId}/media`);
          xhr.upload.onprogress = (event) => {
            if (!event.lengthComputable) return;
            let precedingBytes = 0;
            const progressById = new Map<string, number>();
            for (const item of queued) {
              const loadedForFile = Math.max(
                0,
                Math.min(item.file.size, event.loaded - precedingBytes),
              );
              progressById.set(
                item.id,
                item.file.size === 0 ? 0 : Math.floor((loadedForFile / item.file.size) * 100),
              );
              precedingBytes += item.file.size;
            }
            setUploadItems((current) =>
              current.map((item) =>
                progressById.has(item.id)
                  ? { ...item, progress: progressById.get(item.id) ?? item.progress }
                  : item,
              ),
            );
          };
          xhr.onerror = () => reject(new Error("Falha de rede ao enviar os arquivos."));
          xhr.onload = () => {
            let body: UploadResponse | null = null;
            try {
              body = JSON.parse(xhr.responseText) as UploadResponse;
            } catch {
              body = null;
            }
            resolve({ status: xhr.status, body });
          };
          xhr.send(formData);
        },
      );

      const results = result.body?.results ?? [];
      const resultByIndex = new Map(results.map((entry) => [entry.index, entry]));
      const uploadedCount = queued.filter(
        (_, index) => resultByIndex.get(index)?.media !== undefined,
      ).length;
      const failedCount = queued.length - uploadedCount;
      setUploadItems((current) =>
        current.map((item) => {
          const index = queued.findIndex(({ id }) => id === item.id);
          if (index < 0) return item;
          const itemResult = resultByIndex.get(index);
          if (itemResult?.media) {
            return { ...item, status: "success", progress: 100, error: undefined };
          }
          return {
            ...item,
            status: "error",
            progress: 0,
            error: itemResult?.error ?? result.body?.error ?? "Não foi possível enviar este arquivo.",
          };
        }),
      );

      if (results.length === 0 && result.status >= 400) {
        setMediaError(result.body?.error ?? "Não foi possível enviar os arquivos.");
      } else if (uploadedCount === 0 && failedCount > 0) {
        // Banner visível quando TODOS os arquivos falham (ex.: serviço de
        // mídia indisponível por falta de UPLOADTHING_TOKEN em produção).
        setMediaError(
          `Nenhum arquivo foi enviado. ${result.body?.error ?? "Serviço de mídia indisponível — verifique a configuração do UploadThing."}`,
        );
      } else if (uploadedCount > 0) {
        setMediaSuccess(
          `${uploadedCount} ${uploadedCount === 1 ? "arquivo enviado" : "arquivos enviados"}.`,
        );
      }

      try {
        await loadMedia(musicianId);
      } catch (mediaLoadError) {
        setMediaError(
          mediaLoadError instanceof Error
            ? mediaLoadError.message
            : "Não foi possível atualizar o portfólio.",
        );
      }
      if (uploadedCount > 0 && failedCount > 0) {
        const uploadedLabel =
          uploadedCount === 1 ? "1 arquivo enviado" : `${uploadedCount} arquivos enviados`;
        const failedLabel =
          failedCount === 1 ? "1 arquivo falhou" : `${failedCount} arquivos falharam`;
        setMediaSuccess(
          `${uploadedLabel}; ${failedLabel}. Confira os itens abaixo.`,
        );
      }

      setUploadItems((current) => current.filter((item) => item.status !== "success"));
    } catch (uploadError) {
      const message =
        uploadError instanceof Error ? uploadError.message : "Erro ao enviar arquivos.";
      setMediaError(message);
      setUploadItems((current) =>
        current.map((item) =>
          queuedIds.has(item.id)
            ? { ...item, status: "error", progress: 0, error: message }
            : item,
        ),
      );
    } finally {
      setMediaBusy(false);
    }
  };

  const handleMediaDelete = async (mediaId: string) => {
    if (!musicianId) return;
    if (!window.confirm("Remover esta mídia do seu portfólio?")) return;
    setMediaBusy(true);
    setMediaError("");
    setMediaSuccess("");
    try {
      const response = await fetch(`/api/musicians/${musicianId}/media`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaId }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Erro ao remover");
      }
      await loadMedia(musicianId);
    } catch (deleteError) {
      setMediaError(deleteError instanceof Error ? deleteError.message : "Erro ao remover");
    } finally {
      setMediaBusy(false);
    }
  };

  const handleSetAvatar = async (url: string) => {
    setSaving(true);
    setError("");
    try {
      setPhotoUrl(url);
      await saveProfile(url);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Erro ao definir foto");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-2xl space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full rounded-xl" /></div>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <BackButton />
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Editar perfil</h1>
        <p className="text-sm text-gray-600">Atualize suas informações públicas</p>
      </div>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3"><p className="text-sm text-red-700">{error}</p></div>}
      {success && <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3"><p className="text-sm text-green-700">Perfil atualizado com sucesso!</p></div>}

      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader><h2 className="font-semibold text-gray-900">Dados básicos</h2></CardHeader>
          <CardBody className="space-y-4">
            <Input label="Nome artístico" value={stageName} onChange={(event) => setStageName(event.target.value)} placeholder="Seu nome artístico" required />
            <div><label htmlFor="bio" className="mb-1 block text-sm font-medium text-gray-700">Biografia</label><textarea id="bio" value={bio} onChange={(event) => setBio(event.target.value)} rows={4} maxLength={2000} placeholder="Conte sobre sua experiência, estilo, etc." className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500" /></div>
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <Avatar name={stageName || "Músico"} photoUrl={photoUrl} size="lg" />
              <div className="flex-1"><Input label="URL da foto (ou defina pelo Portfólio abaixo)" type="url" value={photoUrl} onChange={(event) => setPhotoUrl(event.target.value)} placeholder="https://..." /></div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-gray-900">Habilidades (instrumentos e funções)</h2></CardHeader>
          <CardBody>{skillsLoading ? (<div className="flex flex-wrap gap-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>) : (<><div className="flex flex-wrap gap-2">{skills.map((skill) => <button key={skill.id} type="button" className="cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500" aria-pressed={selectedSkills.includes(skill.id)} onClick={() => toggleSkill(skill.id)}><Badge color={selectedSkills.includes(skill.id) ? "blue" : "gray"}>{skill.name}</Badge></button>)}</div>{selectedSkills.length > 0 && <p className="mt-2 text-xs text-gray-400">{selectedSkills.length} habilidade(s) selecionada(s)</p>}{skills.length === 0 && <p className="text-sm text-gray-500">Nenhuma habilidade disponível no catálogo — precisa popular a tabela Skill.</p>}</>)}</CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-gray-900">Estilos musicais (gêneros)</h2></CardHeader>
          <CardBody>{genresLoading ? (<div className="flex flex-wrap gap-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>) : (<><div className="flex flex-wrap gap-2">{genres.map((genre) => <button key={genre.id} type="button" className="cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500" aria-pressed={selectedGenres.includes(genre.id)} onClick={() => toggleGenre(genre.id)}><Badge color={selectedGenres.includes(genre.id) ? "purple" : "gray"}>{genre.name}</Badge></button>)}</div>{selectedGenres.length > 0 && <p className="mt-2 text-xs text-gray-400">{selectedGenres.length} gênero(s) selecionado(s)</p>}{genres.length === 0 && <p className="text-sm text-gray-500">Nenhum gênero disponível no catálogo — precisa popular a tabela Genre.</p>}</>)}</CardBody>
        </Card>

        <Card id="portfolio">
          <CardHeader><h2 className="font-semibold text-gray-900">Portfólio (vídeos, áudios e fotos)</h2></CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
              <div>
                <label htmlFor="mediaType" className="mb-1 block text-sm font-medium text-gray-700">Tipo de mídia</label>
                <select
                  id="mediaType"
                  value={mediaType}
                  disabled={mediaBusy}
                  onChange={(event) => {
                    setMediaType(event.target.value as MediaType);
                    setFileInputKey((key) => key + 1);
                    setMediaSuccess("");
                    setMediaError("");
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
                >
                  <option value="VIDEO">Vídeo</option>
                  <option value="AUDIO">Áudio</option>
                  <option value="IMAGE">Foto</option>
                </select>
              </div>
              <div>
                <label htmlFor="mediaFile" className="mb-1 block text-sm font-medium text-gray-700">Arquivos</label>
                <input
                  key={fileInputKey}
                  id="mediaFile"
                  type="file"
                  multiple
                  accept={ACCEPT_BY_TYPE[mediaType]}
                  disabled={mediaBusy}
                  onChange={(event) => {
                    queueFiles(Array.from(event.target.files ?? []));
                    setFileInputKey((key) => key + 1);
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-sm file:font-medium file:text-brand-700"
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  loading={mediaBusy}
                  disabled={!uploadItems.some((item) => item.status === "queued")}
                  onClick={handleMediaUpload}
                  className="w-full"
                >
                  Enviar arquivos
                </Button>
              </div>
            </div>
            <div
              role="region"
              aria-label="Área para arrastar e soltar arquivos de mídia"
              onDragOver={(event) => {
                event.preventDefault();
                if (!mediaBusy) setDraggingFiles(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDraggingFiles(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDraggingFiles(false);
                if (!mediaBusy) queueFiles(Array.from(event.dataTransfer.files));
              }}
              data-dragging={draggingFiles}
              className="portfolio-dropzone rounded-xl border-2 border-dashed p-6 text-center"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="mx-auto mb-2 h-8 w-8 text-accent-start"
              >
                <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="font-display font-semibold text-primary">
                Arraste fotos e vídeos aqui
              </p>
              <p className="mt-1 text-xs text-gray-500">
                JPG, PNG ou WebP até 5 MB · MP4 ou WebM até 100 MB · MP3 ou WAV até 20 MB
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Ou selecione vários arquivos pelo botão acima.
              </p>
            </div>
            {mediaSuccess && <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3"><p className="text-sm text-green-700">{mediaSuccess}</p></div>}
            {mediaError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3"><p className="text-sm text-red-700">{mediaError}</p></div>}
            {uploadItems.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {uploadItems.map((item) => (
                  <div key={item.id} className="portfolio-preview-frame overflow-hidden rounded-xl">
                    <LocalMediaPreview file={item.file} />
                    <div className="space-y-2 p-3">
                      <p className="truncate text-xs font-medium text-gray-900" title={item.file.name}>
                        {item.file.name}
                      </p>
                      {item.status === "uploading" && (
                        <div
                          role="progressbar"
                          aria-label={`Enviando ${item.file.name}`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={item.progress}
                          className="h-2 overflow-hidden rounded-full bg-gray-200"
                        >
                          <div className="h-full bg-brand-600 transition-[width]" style={{ width: `${item.progress}%` }} />
                        </div>
                      )}
                      {item.error && <p className="text-xs text-red-700">{item.error}</p>}
                      {item.status !== "uploading" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={mediaBusy}
                          onClick={() => setUploadItems((current) => current.filter(({ id }) => id !== item.id))}
                        >
                          Remover da fila
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {medias.length === 0 && uploadItems.length === 0 && (
              <p className="text-sm text-gray-500">Nenhuma mídia no portfólio ainda.</p>
            )}
            {medias.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {medias.map((media) => (
                  <div key={media.id} className="portfolio-preview-frame overflow-hidden rounded-xl">
                    <div className="aspect-square bg-gray-100">
                      {media.type === "IMAGE" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={media.url} alt="Mídia do portfólio" className="h-full w-full object-cover" />
                      ) : media.type === "VIDEO" ? (
                        <video src={media.url} controls className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center px-3">
                          <audio src={media.url} controls className="w-full" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 p-2">
                      {media.type === "IMAGE" && <Button type="button" variant="ghost" size="sm" disabled={mediaBusy} onClick={() => handleSetAvatar(media.url)}>Foto de perfil</Button>}
                      <Button type="button" variant="ghost" size="sm" disabled={mediaBusy} onClick={() => handleMediaDelete(media.id)}>Remover</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-gray-900">Vídeos e redes sociais</h2></CardHeader>
          <CardBody className="space-y-4">
            <Input
              label="URL do YouTube"
              type="text"
              value={youtubeUrl}
              onChange={(event) => setYoutubeUrl(event.target.value)}
              placeholder="youtube.com/watch?v=..."
            />
            <Input
              label="URL do Instagram"
              type="text"
              value={instagramUrl}
              onChange={(event) => setInstagramUrl(event.target.value)}
              placeholder="instagram.com/seu-perfil"
            />
            <Input
              label="WhatsApp (número com DDD, ex.: 5521999999999)"
              type="text"
              value={whatsappUrl}
              onChange={(event) => setWhatsappUrl(event.target.value)}
              placeholder="wa.me/5521999999999"
            />
            <Input
              label="Site"
              type="text"
              value={websiteUrl}
              onChange={(event) => setWebsiteUrl(event.target.value)}
              placeholder="https://seu-site.com.br"
            />
            <Input
              label="URL do Spotify"
              type="text"
              value={spotifyUrl}
              onChange={(event) => setSpotifyUrl(event.target.value)}
              placeholder="open.spotify.com/artist/..."
            />
            {youtubeUrl.trim() && <YouTubeModal url={youtubeUrl.trim()} label="Pré-visualizar YouTube" />}
            {instagramUrl.trim() && (
              <p className="text-sm text-gray-500">
                Instagram será apresentado como link externo, aberto em nova aba.
              </p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><h2 className="font-semibold text-gray-900">Preço e área de atendimento</h2></CardHeader>
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Input label="Preço mínimo (R$)" type="number" min="0" step="0.01" value={priceMin} onChange={(event) => setPriceMin(event.target.value)} placeholder="500" /><Input label="Preço máximo (R$)" type="number" min="0" step="0.01" value={priceMax} onChange={(event) => setPriceMax(event.target.value)} placeholder="2000" /></div>
            <Input label="Raio de atendimento (km)" type="number" min="1" max="500" value={radius} onChange={(event) => setRadius(event.target.value)} placeholder="50" required />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Input label="Latitude" type="number" step="any" value={lat} onChange={(event) => setLat(event.target.value)} placeholder="-22.9068" /><Input label="Longitude" type="number" step="any" value={lng} onChange={(event) => setLng(event.target.value)} placeholder="-43.1729" /></div>
            <Button type="button" variant="secondary" loading={locating} onClick={handleUseMyLocation}>📍 Usar minha localização</Button>
          </CardBody>
        </Card>

        <div className="flex gap-3"><Button type="submit" loading={saving} size="lg" className="flex-1">Salvar perfil</Button><Button type="button" variant="ghost" size="lg" onClick={() => window.history.back()}>Cancelar</Button></div>
      </form>
    </div>
  );
}

function LocalMediaPreview({ file }: { file: File }) {
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!previewUrl) {
    return <div className="aspect-square animate-pulse bg-gray-100" aria-label="Carregando prévia" />;
  }
  if (file.type.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={previewUrl} alt={`Prévia de ${file.name}`} className="aspect-square w-full object-cover" />;
  }
  if (file.type.startsWith("video/")) {
    return <video src={previewUrl} controls className="aspect-square w-full bg-black object-contain" />;
  }
  if (file.type.startsWith("audio/")) {
    return (
      <div className="flex aspect-square items-center justify-center bg-gray-100 p-3">
        <audio src={previewUrl} controls className="w-full" aria-label={`Prévia de ${file.name}`} />
      </div>
    );
  }
  return (
    <div className="flex aspect-square items-center justify-center bg-gray-100 text-3xl" aria-label="Formato não reconhecido">
      📄
    </div>
  );
}