import { useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  GripVertical,
  ImagePlus,
  Link2,
  Plus,
  Star,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  PhotoLightboxModal,
  type GalleryViewMode,
} from "../../features/marketplace/PhotoLightboxModal";
import { uploadsApi } from "../../lib/api";
import { cn } from "../../lib/format";
import { getPhotoThumbUrl, PHOTO_SECTIONS } from "../../lib/media";
import type { PropertyPhoto } from "../../types";

interface MediaUploaderProps {
  gallery: PropertyPhoto[];
  onChange: (gallery: PropertyPhoto[]) => void;
  suggestedSections?: string[];
  propertyTitle?: string;
}

const DEFAULT_SECTIONS = [
  "Exterior",
  "Living Room",
  "Kitchen",
  "Primary Bedroom",
  "Bathroom",
];

export function MediaUploader({
  gallery,
  onChange,
  suggestedSections,
  propertyTitle,
}: MediaUploaderProps) {
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [uploadingSection, setUploadingSection] = useState<string | null>(null);
  const [dragOverSection, setDragOverSection] = useState<string | null>(null);
  const [draggedPhotoIndex, setDraggedPhotoIndex] = useState<number | null>(null);
  const [customSections, setCustomSections] = useState<string[]>([]);
  const [hiddenSections, setHiddenSections] = useState<string[]>([]);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [customSectionName, setCustomSectionName] = useState("");
  const [urlOpenSection, setUrlOpenSection] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [tourPreviewOpen, setTourPreviewOpen] = useState(false);
  const [tourMode, setTourMode] = useState<GalleryViewMode>("tour");
  const [tourIndex, setTourIndex] = useState(0);
  const [error, setError] = useState("");

  const visibleSections = useMemo(() => {
    const base =
      suggestedSections && suggestedSections.length > 0
        ? suggestedSections
        : DEFAULT_SECTIONS;

    const merged: string[] = [];
    const seen = new Set<string>();
    const hiddenSet = new Set(hiddenSections);

    for (const sec of base) {
      const clean = sec.trim();
      if (clean && !seen.has(clean) && !hiddenSet.has(clean)) {
        seen.add(clean);
        merged.push(clean);
      }
    }
    for (const photo of gallery) {
      const clean = photo.section?.trim() || "Other";
      if (!seen.has(clean)) {
        seen.add(clean);
        merged.push(clean);
      }
    }
    for (const sec of customSections) {
      const clean = sec.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        merged.push(clean);
      }
    }

    return merged;
  }, [suggestedSections, gallery, customSections, hiddenSections]);

  const unusedPresetSections = useMemo(() => {
    const active = new Set(visibleSections.map((s) => s.toLowerCase()));
    return PHOTO_SECTIONS.filter((s) => !active.has(s.toLowerCase()));
  }, [visibleSections]);

  const allSectionChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of [...visibleSections, ...PHOTO_SECTIONS]) {
      const clean = s.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    return list;
  }, [visibleSections]);

  const populatedSectionCount = useMemo(() => {
    return new Set(gallery.map((p) => p.section?.trim() || "Other")).size;
  }, [gallery]);

  async function handleFilesForSection(section: string, files: FileList | null) {
    if (!files || files.length === 0) return;
    setError("");
    setUploadingSection(section);
    try {
      const uploaded: PropertyPhoto[] = [];
      for (const file of Array.from(files)) {
        const res = await uploadsApi.uploadFile(file);
        uploaded.push({
          url: res.url,
          thumbnail_url: res.thumbnail_url ?? res.url,
          section,
          caption: "",
        });
      }
      onChange([...gallery, ...uploaded]);
      setHiddenSections((prev) => prev.filter((s) => s !== section));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingSection(null);
      const inputEl = fileInputRefs.current[section];
      if (inputEl) inputEl.value = "";
    }
  }

  function addUrlToSection(section: string) {
    const clean = urlInput.trim();
    if (!clean) return;
    onChange([
      ...gallery,
      {
        url: clean,
        thumbnail_url: clean,
        section,
        caption: "",
      },
    ]);
    setHiddenSections((prev) => prev.filter((s) => s !== section));
    setUrlInput("");
    setUrlOpenSection(null);
  }

  function updatePhoto(idx: number, patch: Partial<PropertyPhoto>) {
    onChange(gallery.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  }

  function movePhoto(fromIdx: number, toIdx: number) {
    if (toIdx < 0 || toIdx >= gallery.length || fromIdx === toIdx) return;
    const next = [...gallery];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange(next);
  }

  function setCover(idx: number) {
    movePhoto(idx, 0);
  }

  function addSection(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setHiddenSections((prev) => prev.filter((s) => s !== clean));
    setCustomSections((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setCustomSectionName("");
    setAddSectionOpen(false);
  }

  function hideEmptySection(section: string) {
    setCustomSections((prev) => prev.filter((s) => s !== section));
    setHiddenSections((prev) => (prev.includes(section) ? prev : [...prev, section]));
  }

  const coverPhoto = gallery[0];

  return (
    <div className="space-y-4">
      {/* Top summary & tour preview bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-stone/45 p-3.5">
        <div className="flex items-center gap-3">
          {coverPhoto ? (
            <img
              src={getPhotoThumbUrl(coverPhoto)}
              alt="Cover photo preview"
              className="h-11 w-14 shrink-0 rounded-xl border border-line object-cover"
            />
          ) : (
            <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl border border-dashed border-line-strong bg-white text-ink-faint">
              <ImagePlus size={16} />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-ink">
              {coverPhoto
                ? `Cover photo: ${coverPhoto.section || "Exterior"}`
                : "Upload photos directly into each room section below"}
            </p>
            <p className="text-[11px] text-ink-muted">
              {gallery.length === 0
                ? "Auto-converted to WebP · Drag photos between rooms anytime"
                : `${gallery.length} ${gallery.length === 1 ? "photo" : "photos"} across ${populatedSectionCount} ${populatedSectionCount === 1 ? "section" : "sections"}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={gallery.length === 0}
            onClick={() => {
              setTourMode("tour");
              setTourIndex(0);
              setTourPreviewOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Eye size={13} /> Preview Photo Tour
          </button>
          <button
            type="button"
            onClick={() => setAddSectionOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            <Plus size={13} /> Add Room Section
          </button>
        </div>
      </div>

      {/* Add room section drawer */}
      {addSectionOpen && (
        <div className="space-y-3 rounded-2xl border border-line bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">Choose a room or add a custom section</p>
            <button
              type="button"
              onClick={() => setAddSectionOpen(false)}
              className="rounded-full p-1 text-ink-muted hover:bg-stone hover:text-ink"
              aria-label="Close add section picker"
            >
              <X size={14} />
            </button>
          </div>

          {unusedPresetSections.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {unusedPresetSections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => addSection(sec)}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-stone/50 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-brand hover:bg-brand-soft"
                >
                  <Plus size={11} /> {sec}
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={customSectionName}
              onChange={(e) => setCustomSectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSection(customSectionName);
                }
              }}
              placeholder="Or type custom section (e.g. Cinema Room, Rooftop Lounge)"
              className="flex-1 rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-faint"
            />
            <button
              type="button"
              onClick={() => addSection(customSectionName)}
              disabled={!customSectionName.trim()}
              className="rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-xl bg-red-50 px-3.5 py-2 text-xs font-medium text-danger">
          {error}
        </p>
      )}

      {/* Room-first section buckets */}
      <div className="space-y-3.5">
        {visibleSections.map((section) => {
          const sectionPhotos = gallery
            .map((photo, globalIndex) => ({ photo, globalIndex }))
            .filter(({ photo }) => (photo.section?.trim() || "Other") === section);

          const isDragTarget = dragOverSection === section;
          const isUploadingHere = uploadingSection === section;

          return (
            <div
              key={section}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverSection !== section) setDragOverSection(section);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverSection(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverSection(null);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  void handleFilesForSection(section, e.dataTransfer.files);
                  return;
                }
                const rawIdx = e.dataTransfer.getData("text/plain");
                const parsedIdx = rawIdx !== "" ? Number(rawIdx) : draggedPhotoIndex;
                if (
                  parsedIdx !== null &&
                  Number.isInteger(parsedIdx) &&
                  parsedIdx >= 0 &&
                  parsedIdx < gallery.length
                ) {
                  updatePhoto(parsedIdx, { section });
                }
                setDraggedPhotoIndex(null);
              }}
              className={cn(
                "rounded-2xl border bg-white/90 p-3.5 transition-colors sm:p-4",
                isDragTarget ? "border-brand bg-brand-soft/35 ring-2 ring-brand/25" : "border-line",
              )}
            >
              {/* Section header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-ink">{section}</h4>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      sectionPhotos.length > 0
                        ? "bg-brand-soft text-brand"
                        : "bg-stone text-ink-faint",
                    )}
                  >
                    {sectionPhotos.length === 0
                      ? "Empty"
                      : `${sectionPhotos.length} ${sectionPhotos.length === 1 ? "photo" : "photos"}`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    ref={(el) => {
                      fileInputRefs.current[section] = el;
                    }}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleFilesForSection(section, e.target.files)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRefs.current[section]?.click()}
                    disabled={Boolean(uploadingSection)}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-stone/60 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:opacity-50"
                  >
                    <UploadCloud size={13} />
                    {isUploadingHere ? "Uploading..." : "Add photos"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUrlOpenSection((prev) => (prev === section ? null : section));
                      setUrlInput("");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors",
                      urlOpenSection === section
                        ? "border-ink bg-ink text-white"
                        : "border-line bg-white text-ink-muted hover:bg-stone hover:text-ink",
                    )}
                    title={`Paste image URL for ${section}`}
                  >
                    <Link2 size={12} /> URL
                  </button>
                  {sectionPhotos.length === 0 && visibleSections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => hideEmptySection(section)}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-stone hover:text-ink"
                      aria-label={`Hide empty ${section} section`}
                      title="Hide empty section"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Inline URL input */}
              {urlOpenSection === section && (
                <div className="mt-3 flex gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addUrlToSection(section);
                      }
                    }}
                    placeholder={`Paste image URL for ${section} (https://...)`}
                    className="flex-1 rounded-xl border border-line bg-white px-3 py-1.5 text-xs text-ink placeholder:text-ink-faint"
                  />
                  <button
                    type="button"
                    onClick={() => addUrlToSection(section)}
                    disabled={!urlInput.trim()}
                    className="rounded-xl bg-ink px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              )}

              {/* Empty drop strip or photo grid */}
              {sectionPhotos.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRefs.current[section]?.click()}
                  className={cn(
                    "mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-4 text-xs transition-colors",
                    isDragTarget
                      ? "border-brand bg-brand-soft/40 font-medium text-brand"
                      : "border-line-strong bg-stone/40 text-ink-muted hover:bg-stone/70",
                  )}
                >
                  <ImagePlus size={15} />
                  <span>
                    {isUploadingHere
                      ? `Optimizing ${section} photos to WebP...`
                      : `Drop ${section} photos here or click to upload`}
                  </span>
                </button>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {sectionPhotos.map(({ photo, globalIndex }, localIdx) => {
                    const isWebp =
                      photo.url.toLowerCase().includes(".webp") ||
                      photo.url.toLowerCase().includes("fm=webp");
                    const prevInSection = sectionPhotos[localIdx - 1];
                    const nextInSection = sectionPhotos[localIdx + 1];

                    return (
                      <div
                        key={`${photo.url}-${globalIndex}`}
                        draggable
                        onDragStart={(e) => {
                          setDraggedPhotoIndex(globalIndex);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(globalIndex));
                        }}
                        onDragEnd={() => {
                          setDraggedPhotoIndex(null);
                          setDragOverSection(null);
                        }}
                        className="group overflow-hidden rounded-2xl border border-line bg-white shadow-xs"
                      >
                        <div className="relative aspect-[4/3] overflow-hidden bg-stone">
                          <img
                            src={getPhotoThumbUrl(photo)}
                            alt={photo.caption || `${section} photo ${localIdx + 1}`}
                            loading="lazy"
                            onClick={() => {
                              setTourIndex(globalIndex);
                              setTourMode("lightbox");
                              setTourPreviewOpen(true);
                            }}
                            className="h-full w-full cursor-pointer object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />

                          {globalIndex === 0 ? (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-ink/90 px-2.5 py-0.5 text-[10px] font-medium text-white shadow-xs">
                              <Star size={10} className="fill-white" /> Cover
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCover(globalIndex)}
                              className="absolute top-2 left-2 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-medium text-ink shadow-xs transition-colors hover:bg-white"
                            >
                              Set Cover
                            </button>
                          )}

                          <span
                            title="Drag to another section"
                            className="absolute bottom-2 right-2 hidden items-center gap-0.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90 sm:inline-flex"
                          >
                            <GripVertical size={11} /> Drag
                          </span>

                          {isWebp && (
                            <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                              WebP
                            </span>
                          )}

                          <div className="absolute top-2 right-2 flex items-center gap-1">
                            {prevInSection && (
                              <button
                                type="button"
                                onClick={() => movePhoto(globalIndex, prevInSection.globalIndex)}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-ink shadow-xs hover:bg-white"
                                aria-label="Move photo earlier"
                              >
                                <ChevronLeft size={13} />
                              </button>
                            )}
                            {nextInSection && (
                              <button
                                type="button"
                                onClick={() => movePhoto(globalIndex, nextInSection.globalIndex)}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-ink shadow-xs hover:bg-white"
                                aria-label="Move photo later"
                              >
                                <ChevronRight size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onChange(gallery.filter((_, i) => i !== globalIndex))}
                              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-danger shadow-xs hover:bg-white"
                              aria-label="Remove photo"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2 p-2.5">
                          <input
                            type="text"
                            value={photo.caption ?? ""}
                            onChange={(e) => updatePhoto(globalIndex, { caption: e.target.value })}
                            placeholder="Optional caption (e.g. Double-height lounge)"
                            className="w-full rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-faint"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-ink-faint">Section:</span>
                            <select
                              aria-label={`Move photo ${globalIndex + 1} to section`}
                              value={photo.section}
                              onChange={(e) => updatePhoto(globalIndex, { section: e.target.value })}
                              className="flex-1 rounded-xl border border-line bg-stone/50 px-2 py-1 text-[11px] font-medium text-ink"
                            >
                              {allSectionChoices.map((sec) => (
                                <option key={sec} value={sec}>
                                  {sec}
                                </option>
                              ))}
                              {!allSectionChoices.includes(photo.section) && (
                                <option value={photo.section}>{photo.section}</option>
                              )}
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <PhotoLightboxModal
        open={tourPreviewOpen}
        mode={tourMode}
        title={propertyTitle?.trim() || "Property Photo Tour Preview"}
        photos={gallery}
        index={tourIndex}
        onModeChange={setTourMode}
        onIndexChange={setTourIndex}
        onClose={() => setTourPreviewOpen(false)}
      />
    </div>
  );
}
