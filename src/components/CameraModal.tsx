import React, { useEffect, useMemo, useState } from 'react';
import { Camera, Project, ShareLink } from '../lib/types';
import { X, Cctv, FolderOpen, Link2, Check } from 'lucide-react';

interface CameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (camera: Camera) => void;
  projects: Project[];
  initialCamera?: Camera | null;
  defaultProjectId?: string | null;
  shareLinks?: ShareLink[];
  onUpdateShareLink?: (link: ShareLink) => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  isOpen,
  onClose,
  onSave,
  projects,
  initialCamera,
  defaultProjectId,
  shareLinks = [],
  onUpdateShareLink,
}) => {
  const [projectId, setProjectId] = useState(
    initialCamera?.projectId || defaultProjectId || projects[0]?.id || ''
  );
  const [name, setName] = useState(initialCamera?.name || '');
  const [linkTitles, setLinkTitles] = useState<Record<string, string>>({});

  const cameraLinks = useMemo(() => {
    if (!initialCamera?.id) return [];
    return shareLinks.filter((link) => (link.cameraIds || []).includes(initialCamera.id));
  }, [shareLinks, initialCamera?.id]);

  useEffect(() => {
    if (!isOpen) return;
    setProjectId(initialCamera?.projectId || defaultProjectId || projects[0]?.id || '');
    setName(initialCamera?.name || '');
    const initialTitles: Record<string, string> = {};
    for (const link of cameraLinks) {
      initialTitles[link.id] = link.title || '';
    }
    setLinkTitles(initialTitles);
  }, [isOpen, initialCamera, defaultProjectId, projects, cameraLinks]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const cleanName = name.trim() || initialCamera?.name || 'Cámara';

    const updatedCamera: Camera = initialCamera
      ? {
          ...initialCamera,
          projectId,
          name: cleanName,
        }
      : {
          id: `cam-${Date.now()}`,
          projectId,
          name: cleanName,
          deviceType: 'hikvision_dvr',
          host: '127.0.0.1',
          port: 554,
          onvifPort: 80,
          username: '',
          channel: 1,
          streamType: 'main',
          rtspUrl: '',
          status: 'online',
          fps: 25,
          resolution: '1920x1080 (1080p FHD)',
          bitrateKbps: 2048,
          codec: 'H.264',
          locationDesc: cleanName,
          ptzSupported: false,
          nightVision: false,
          notes: '',
        };

    onSave(updatedCamera);

    if (onUpdateShareLink && cameraLinks.length > 0) {
      for (const link of cameraLinks) {
        const nextTitle = (linkTitles[link.id] ?? link.title ?? '').trim();
        if (nextTitle && nextTitle !== (link.title || '').trim()) {
          onUpdateShareLink({
            ...link,
            title: nextTitle,
          });
        }
      }
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl text-neutral-100 my-6">
        {/* Encabezado */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-600/20 text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0">
              <Cctv className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                {initialCamera ? 'Configurar Cámara' : 'Nueva Cámara'}
              </h2>
              <p className="text-[11px] text-neutral-400">
                Nombre en plataforma, carpeta asignada y nombre de enlaces
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario limpio (sin opciones técnicas de DVR) */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Nombre de la cámara */}
          <div>
            <label className="block text-neutral-300 font-semibold mb-1.5">
              Nombre de la cámara (en plataforma y enlaces)
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Barrio El Rosario Nuevo 1"
              className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Mover a carpeta / proyecto */}
          <div>
            <label className="flex items-center gap-1.5 text-neutral-300 font-semibold mb-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>Carpeta / Proyecto</span>
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Nombres de enlaces asociados */}
          {initialCamera && (
            <div className="pt-2 border-t border-neutral-800 space-y-2.5">
              <div className="flex items-center gap-1.5 text-neutral-300 font-semibold">
                <Link2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Nombre del enlace ({cameraLinks.length})</span>
              </div>

              {cameraLinks.length === 0 ? (
                <p className="text-[11px] text-neutral-500 bg-neutral-950/70 border border-neutral-800 rounded-xl px-3 py-2.5">
                  Esta cámara todavía no tiene enlaces creados. Puedes generar uno desde la pestaña Enlaces.
                </p>
              ) : (
                <div className="space-y-2">
                  {cameraLinks.map((link) => (
                    <div
                      key={link.id}
                      className="bg-neutral-950/80 border border-neutral-800 rounded-xl p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-neutral-400">
                        <span className="truncate">/{link.token}</span>
                        <span>
                          {link.cameraIds.length === 1
                            ? 'Enlace individual'
                            : `${link.cameraIds.length} cámaras`}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={linkTitles[link.id] ?? link.title ?? ''}
                        onChange={(e) =>
                          setLinkTitles((prev) => ({
                            ...prev,
                            [link.id]: e.target.value,
                          }))
                        }
                        placeholder="Nombre del enlace"
                        className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Botones */}
          <div className="pt-3 border-t border-neutral-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Guardar Cambios</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
