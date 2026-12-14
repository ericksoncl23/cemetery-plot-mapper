"use client";

import React, { useRef, useState } from "react";
import {
  Award,
  BookOpen,
  Calendar,
  Camera,
  Check,
  Crosshair,
  FileCheck2,
  ImagePlus,
  Navigation,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  DeedRecord,
  IntermentRecord,
  PLOT_STATUS_META,
  PLOT_TYPE_LABELS,
  PlotRecord,
  PlotStatus,
} from "@/lib/types";

interface PlotInspectorProps {
  plot: PlotRecord;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onFlyToPlot: (plot: PlotRecord) => void;
  onToggleWalkRoute: (plot: PlotRecord) => void;
  isWalkRouteActive: boolean;
}

/**
 * Downscale oversized smartphone photos (>1600px) in browser before upload
 * so field uploads over mobile data are fast and lightweight.
 */
async function compressImageIfLarge(file: File): Promise<File> {
  if (
    file.size < 1.2 * 1024 * 1024 ||
    !["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(
      file.type.toLowerCase()
    )
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      const { width, height } = img;
      if (width <= maxDim && height <= maxDim) {
        resolve(file);
        return;
      }

      const scale = Math.min(maxDim / width, maxDim / height);
      const targetW = Math.round(width * scale);
      const targetH = Math.round(height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(
            new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {
              type: "image/jpeg",
            })
          );
        },
        "image/jpeg",
        0.86
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function PlotInspector({
  plot,
  onClose,
  onRefresh,
  onFlyToPlot,
  onToggleWalkRoute,
  isWalkRouteActive,
}: PlotInspectorProps) {
  const [activeTab, setActiveTab] = useState<"DETAILS" | "INTERMENTS" | "DEEDS">(
    "DETAILS"
  );

  // Editable Plot Details state
  const [status, setStatus] = useState<PlotStatus>(plot.status);
  const [plotType, setPlotType] = useState(plot.plotType);
  const [price, setPrice] = useState(plot.price);
  const [capacity, setCapacity] = useState(plot.capacity);
  const [widthFt, setWidthFt] = useState(plot.widthFt);
  const [lengthFt, setLengthFt] = useState(plot.lengthFt);
  const [rotationDeg, setRotationDeg] = useState(plot.rotationDeg);
  const [monumentType, setMonumentType] = useState(plot.monumentType || "");
  const [notes, setNotes] = useState(plot.notes || "");
  const [savingPlot, setSavingPlot] = useState(false);
  const [plotSaveError, setPlotSaveError] = useState<string | null>(null);

  // Plot / Headstone Photo upload state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // New Interment form state
  const [showAddInterment, setShowAddInterment] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [maidenName, setMaidenName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [deathDate, setDeathDate] = useState("");
  const [burialDate, setBurialDate] = useState("");
  const [intermentType, setIntermentType] = useState(
    plot.interments.length > 0 ? "CREMATION" : "FULL_BURIAL"
  );
  const [isVeteran, setIsVeteran] = useState(false);
  const [veteranBranch, setVeteranBranch] = useState("");
  const [epitaph, setEpitaph] = useState("");
  const [obituary, setObituary] = useState("");
  const [funeralHome, setFuneralHome] = useState("");
  const [savingInterment, setSavingInterment] = useState(false);
  const [intermentError, setIntermentError] = useState<string | null>(null);

  // Cemetery Service Fee Estimator state
  const [feeService, setFeeService] = useState<
    "CASKET" | "CREMAIN" | "DOUBLE_CREMAIN" | "NONE"
  >("CASKET");
  const [feeSecondOrThird, setFeeSecondOrThird] = useState(
    plot.interments.length > 0
  );
  const [feeAssoc, setFeeAssoc] = useState(true);
  const [feeStaking, setFeeStaking] = useState(false);
  const [feeDeedTransfer, setFeeDeedTransfer] = useState(false);
  const [feeOvertime, setFeeOvertime] = useState<"NONE" | "SAT_AFTER3" | "SUN_HOL">(
    "NONE"
  );

  // New Deed form state
  const [showAddDeed, setShowAddDeed] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [purchasePrice, setPurchasePrice] = useState(plot.price);
  const [deedNotes, setDeedNotes] = useState("");
  const [savingDeed, setSavingDeed] = useState(false);

  // Edit Existing Interment state
  const [editingIntermentId, setEditingIntermentId] = useState<string | null>(
    null
  );
  const [editInterment, setEditInterment] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    maidenName: "",
    birthDate: "",
    deathDate: "",
    burialDate: "",
    intermentType: "FULL_BURIAL",
    isVeteran: false,
    veteranBranch: "",
    funeralHome: "",
    epitaph: "",
    obituary: "",
    isPublic: true,
  });
  const [savingEditInterment, setSavingEditInterment] = useState(false);
  const [editIntermentError, setEditIntermentError] = useState<string | null>(
    null
  );

  // Edit Existing Deed state
  const [editingDeedId, setEditingDeedId] = useState<string | null>(null);
  const [editDeed, setEditDeed] = useState({
    deedNumber: "",
    ownerName: "",
    ownerPhone: "",
    ownerEmail: "",
    ownerAddress: "",
    purchaseDate: "",
    purchasePrice: 900,
    status: "ACTIVE",
    notes: "",
  });
  const [savingEditDeed, setSavingEditDeed] = useState(false);
  const [editDeedError, setEditDeedError] = useState<string | null>(null);

  // Sync derived defaults when plot status or interment count updates
  const syncSignature = `${plot.id}:${plot.status}:${plot.interments.length}`;
  const [prevSignature, setPrevSignature] = useState(syncSignature);
  if (prevSignature !== syncSignature) {
    setPrevSignature(syncSignature);
    setStatus(plot.status);
    setIntermentType(plot.interments.length > 0 ? "CREMATION" : "FULL_BURIAL");
    setFeeSecondOrThird(plot.interments.length > 0);
  }

  const handlePhotoFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setUploadingPhoto(true);
    setPhotoError(null);
    try {
      const prepared = await compressImageIfLarge(rawFile);
      const formData = new FormData();
      formData.append("file", prepared);

      const res = await fetch(`/api/plots/${plot.id}/photo`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setPhotoError(data.error || "Failed to upload photo.");
        return;
      }
      await onRefresh();
    } catch {
      setPhotoError("Network error while uploading photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!window.confirm(`Remove the photo from plot ${plot.plotNumber}?`)) {
      return;
    }
    setUploadingPhoto(true);
    setPhotoError(null);
    try {
      const res = await fetch(`/api/plots/${plot.id}/photo`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefresh();
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSavePlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlot(true);
    setPlotSaveError(null);
    try {
      const res = await fetch(`/api/plots/${plot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          plotType,
          price: Number(price),
          capacity: Number(capacity),
          widthFt: Number(widthFt),
          lengthFt: Number(lengthFt),
          rotationDeg: Number(rotationDeg),
          monumentType,
          notes,
        }),
      });
      if (res.ok) {
        await onRefresh();
      } else {
        const payload = await res.json().catch(() => ({}));
        setPlotSaveError(payload.error || "Failed to save plot details.");
      }
    } finally {
      setSavingPlot(false);
    }
  };

  const handleQuickStatus = async (nextStatus: PlotStatus) => {
    setStatus(nextStatus);
    await fetch(`/api/plots/${plot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await onRefresh();
  };

  const handleDeletePlot = async () => {
    if (
      !window.confirm(
        `Delete plot ${plot.plotNumber} and any associated records?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/plots/${plot.id}`, { method: "DELETE" });
    if (res.ok) {
      onClose();
      await onRefresh();
    }
  };

  const handleCreateInterment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) return;
    setSavingInterment(true);
    setIntermentError(null);
    try {
      const res = await fetch("/api/interments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          firstName,
          middleName,
          lastName,
          maidenName,
          birthDate,
          deathDate,
          burialDate,
          intermentType,
          isVeteran,
          veteranBranch,
          epitaph,
          obituary,
          funeralHome,
          isPublic: true,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setIntermentError(payload.error || "Unable to record interment");
        return;
      }
      setFirstName("");
      setMiddleName("");
      setLastName("");
      setMaidenName("");
      setBirthDate("");
      setDeathDate("");
      setBurialDate("");
      setIsVeteran(false);
      setVeteranBranch("");
      setEpitaph("");
      setObituary("");
      setFuneralHome("");
      setShowAddInterment(false);
      await onRefresh();
    } finally {
      setSavingInterment(false);
    }
  };

  const handleStartEditInterment = (person: IntermentRecord) => {
    setShowAddInterment(false);
    setEditingIntermentId(person.id);
    setEditIntermentError(null);
    setEditInterment({
      firstName: person.firstName || "",
      middleName: person.middleName || "",
      lastName: person.lastName || "",
      maidenName: person.maidenName || "",
      birthDate: person.birthDate || "",
      deathDate: person.deathDate || "",
      burialDate: person.burialDate || "",
      intermentType: person.intermentType || "FULL_BURIAL",
      isVeteran: Boolean(person.isVeteran),
      veteranBranch: person.veteranBranch || "",
      funeralHome: person.funeralHome || "",
      epitaph: person.epitaph || "",
      obituary: person.obituary || "",
      isPublic: person.isPublic !== false,
    });
  };

  const handleSaveEditInterment = async (
    e: React.FormEvent,
    intermentId: string
  ) => {
    e.preventDefault();
    if (!editInterment.firstName.trim() || !editInterment.lastName.trim()) {
      setEditIntermentError("First name and last name are required.");
      return;
    }
    setSavingEditInterment(true);
    setEditIntermentError(null);
    try {
      const res = await fetch(`/api/interments/${intermentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editInterment),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditIntermentError(payload.error || "Failed to update burial record.");
        return;
      }
      setEditingIntermentId(null);
      await onRefresh();
    } finally {
      setSavingEditInterment(false);
    }
  };

  const handleDeleteInterment = async (intermentId: string) => {
    if (!window.confirm("Remove this interment record from the plot?")) return;
    const res = await fetch(`/api/interments/${intermentId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (editingIntermentId === intermentId) setEditingIntermentId(null);
      await onRefresh();
    }
  };

  const handleStartEditDeed = (deed: DeedRecord) => {
    setShowAddDeed(false);
    setEditingDeedId(deed.id);
    setEditDeedError(null);
    setEditDeed({
      deedNumber: deed.deedNumber || "",
      ownerName: deed.ownerName || "",
      ownerPhone: deed.ownerPhone || "",
      ownerEmail: deed.ownerEmail || "",
      ownerAddress: deed.ownerAddress || "",
      purchaseDate: deed.purchaseDate || "",
      purchasePrice: deed.purchasePrice ?? 900,
      status: deed.status || "ACTIVE",
      notes: deed.notes || "",
    });
  };

  const handleSaveEditDeed = async (e: React.FormEvent, deedId: string) => {
    e.preventDefault();
    if (!editDeed.ownerName.trim() || !editDeed.deedNumber.trim()) {
      setEditDeedError("Deed number and owner name are required.");
      return;
    }
    setSavingEditDeed(true);
    setEditDeedError(null);
    try {
      const res = await fetch(`/api/deeds/${deedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editDeed,
          purchasePrice: Number(editDeed.purchasePrice),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditDeedError(payload.error || "Failed to update deed.");
        return;
      }
      setEditingDeedId(null);
      await onRefresh();
    } finally {
      setSavingEditDeed(false);
    }
  };

  const handleCreateDeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim()) return;
    setSavingDeed(true);
    try {
      const res = await fetch("/api/deeds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: plot.id,
          ownerName,
          ownerEmail,
          ownerPhone,
          purchaseDate,
          purchasePrice: Number(purchasePrice),
          notes: deedNotes,
        }),
      });
      if (res.ok) {
        setOwnerName("");
        setOwnerEmail("");
        setOwnerPhone("");
        setDeedNotes("");
        setShowAddDeed(false);
        await onRefresh();
      }
    } finally {
      setSavingDeed(false);
    }
  };

  const handleDeleteDeed = async (deedId: string) => {
    if (!window.confirm("Revoke and remove this Right of Interment deed?")) {
      return;
    }
    const res = await fetch(`/api/deeds/${deedId}`, { method: "DELETE" });
    if (res.ok) {
      if (editingDeedId === deedId) setEditingDeedId(null);
      await onRefresh();
    }
  };

  const statusMeta = PLOT_STATUS_META[plot.status] || PLOT_STATUS_META.AVAILABLE;

  return (
    <aside className="absolute inset-x-0 bottom-0 z-30 h-[62dvh] rounded-t-2xl border-t lg:rounded-none lg:border-t-0 lg:static lg:z-auto w-full lg:w-[390px] shrink-0 lg:h-full bg-slate-950 lg:border-l border-slate-800 shadow-2xl lg:shadow-none flex flex-col overflow-hidden">
      {/* Mobile Drag/Sheet Pill */}
      <div className="lg:hidden flex justify-center pt-2 pb-0.5 bg-slate-900/60">
        <span className="w-10 h-1 rounded-full bg-slate-700" />
      </div>
      {/* Header */}
      <div className="p-3.5 sm:p-4 border-b border-slate-800 bg-slate-900/60">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white font-mono">
                {plot.plotNumber}
              </h2>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {plot.section?.name} • Row {plot.rowLabel}
              {plot.lotNumber ? ` • Lot ${plot.lotNumber}` : ""} • Grave{" "}
              {plot.graveNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex items-center gap-2 mt-3">
          <button
            type="button"
            onClick={() => onFlyToPlot(plot)}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition"
          >
            <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
            <span>Zoom to Plot</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleWalkRoute(plot)}
            className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isWalkRouteActive
                ? "bg-sky-500/20 border-sky-400 text-sky-200"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
            }`}
          >
            <Navigation className="w-3.5 h-3.5 text-sky-400" />
            <span>{isWalkRouteActive ? "Hide Route" : "Gate Route"}</span>
          </button>
          <button
            type="button"
            onClick={handleDeletePlot}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/80 border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition"
            title="Delete Plot"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1 mt-3 border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("DETAILS")}
            className={`py-1.5 rounded-lg font-medium transition ${
              activeTab === "DETAILS"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("INTERMENTS")}
            className={`py-1.5 rounded-lg font-medium transition ${
              activeTab === "INTERMENTS"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Burials ({plot.interments.length}/{plot.capacity})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("DEEDS")}
            className={`py-1.5 rounded-lg font-medium transition ${
              activeTab === "DEEDS"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Deeds ({plot.deeds.length})
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {activeTab === "DETAILS" && (
          <form onSubmit={handleSavePlot} className="space-y-4">
            {/* Plot / Headstone Photo Card */}
            <div className="rounded-xl bg-slate-900/65 border border-slate-800 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Plot / Headstone Photo</span>
                </span>
                {plot.headstonePhotoUrl && (
                  <span className="text-[10.5px] text-emerald-400 font-medium">
                    Visible on Public Site
                  </span>
                )}
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoFileSelected}
                className="hidden"
              />

              {plot.headstonePhotoUrl ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="relative group block w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950 cursor-pointer"
                    title="Click to view full size"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={plot.headstonePhotoUrl}
                      alt={`Plot ${plot.plotNumber}`}
                      className="w-full h-44 object-cover group-hover:scale-[1.02] transition duration-200"
                    />
                    <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/80 border border-white/15 px-2 py-0.5 text-[10px] text-slate-200">
                      Click to enlarge
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 py-1.5 text-xs font-medium text-slate-200 transition cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                      <span>
                        {uploadingPhoto ? "Uploading..." : "Replace Photo"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={handleRemovePhoto}
                      className="rounded-lg bg-slate-900 hover:bg-rose-950/70 border border-slate-800 hover:border-rose-500/40 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-200 transition cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-700 hover:border-emerald-400/60 bg-slate-950/60 hover:bg-slate-950 py-5 px-3 text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  <ImagePlus className="w-5 h-5 text-emerald-400" />
                  <span className="font-medium text-xs text-slate-200">
                    {uploadingPhoto
                      ? "Uploading Plot Photo..."
                      : "Upload Plot or Headstone Picture"}
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    JPG, PNG, WebP (auto-optimized for fast visitor loading)
                  </span>
                </button>
              )}

              {photoError && (
                <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                  {photoError}
                </div>
              )}
            </div>

            {/* Quick Status Selector */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Plot Availability Status
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  ["AVAILABLE", "RESERVED", "OCCUPIED", "MAINTENANCE"] as PlotStatus[]
                ).map((st) => {
                  const meta = PLOT_STATUS_META[st];
                  const active = status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleQuickStatus(st)}
                      className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-left transition ${
                        active
                          ? "bg-slate-800 border-white/40 text-white font-semibold"
                          : "bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.fill }}
                      />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Inventory Attributes */}
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3 space-y-3">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Inventory & Pricing
              </span>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Plot Classification
                  </label>
                  <select
                    value={plotType}
                    onChange={(e) => setPlotType(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-white"
                  >
                    {Object.entries(PLOT_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Price (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Max Interments
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-white"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Monument / Headstone Specification
                  </label>
                  <input
                    type="text"
                    value={monumentType}
                    onChange={(e) => setMonumentType(e.target.value)}
                    placeholder="e.g. Upright Gray Granite, Flat Bronze Marker..."
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2.5 py-1.5 text-white"
                  />
                </div>
              </div>
            </div>

            {/* GIS Polygon Geometry */}
            <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  GIS Polygon Dimensions
                </span>
                <span className="font-mono text-[10.5px] text-slate-500">
                  {plot.lat.toFixed(6)}°, {plot.lng.toFixed(6)}°
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Width (ft)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={1}
                    value={widthFt}
                    onChange={(e) => setWidthFt(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Length (ft)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={1}
                    value={lengthFt}
                    onChange={(e) => setLengthFt(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Angle (°)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={360}
                    value={rotationDeg}
                    onChange={(e) => setRotationDeg(Number(e.target.value))}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700/80 px-2 py-1.5 text-white"
                  />
                </div>
              </div>
            </div>

            {/* Superintendent Notes */}
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Grounds & Record Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Vault requirements, monument foundation notes, perpetual care remarks..."
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-2 text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {plotSaveError && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-2 text-[11px] text-rose-200">
                {plotSaveError}
              </div>
            )}

            <button
              type="submit"
              disabled={savingPlot}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold py-2.5 transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{savingPlot ? "Saving Changes..." : "Save Plot Details"}</span>
            </button>
          </form>
        )}

        {activeTab === "INTERMENTS" && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 text-[11px] text-slate-300 leading-relaxed">
              <strong className="text-emerald-300">Interment Policy:</strong>{" "}
              Up to {plot.capacity} interment(s) per plot. Full casket burial is
              permitted on the <strong>1st interment only</strong>; additional
              spaces may be used for cremation or urn interments.
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Interment & Memorial Registry
              </span>
              <button
                type="button"
                disabled={plot.interments.length >= plot.capacity}
                onClick={() => {
                  setIntermentError(null);
                  setShowAddInterment((v) => !v);
                }}
                className="flex items-center gap-1 rounded-lg bg-blue-500 hover:bg-blue-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold px-2.5 py-1 text-xs transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{showAddInterment ? "Cancel" : "Record Burial"}</span>
              </button>
            </div>

            {showAddInterment && (
              <form
                onSubmit={handleCreateInterment}
                className="rounded-xl bg-slate-900 border border-blue-500/40 p-3 space-y-2.5"
              >
                <div className="font-semibold text-blue-300 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Interment Record</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      First Name *
                    </label>
                    <input
                      required
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Last Name *
                    </label>
                    <input
                      required
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Middle Name
                    </label>
                    <input
                      type="text"
                      value={middleName}
                      onChange={(e) => setMiddleName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Maiden Name
                    </label>
                    <input
                      type="text"
                      value={maidenName}
                      onChange={(e) => setMaidenName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Birth Date
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Passing Date
                    </label>
                    <input
                      type="date"
                      value={deathDate}
                      onChange={(e) => setDeathDate(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Burial Date
                    </label>
                    <input
                      type="date"
                      value={burialDate}
                      onChange={(e) => setBurialDate(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Interment Type
                    </label>
                    <select
                      value={intermentType}
                      onChange={(e) => setIntermentType(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    >
                      <option value="FULL_BURIAL">Full Casket Burial</option>
                      <option value="CREMATION">Cremation Burial</option>
                      <option value="INURNMENT">Urn Inurnment</option>
                      <option value="ENTOMBMENT">Crypt Entombment</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isVeteran}
                    onChange={(e) => setIsVeteran(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span className="text-slate-200 font-medium">
                    Military Veteran Honor Flag (★)
                  </span>
                </label>

                {isVeteran && (
                  <input
                    type="text"
                    placeholder="Branch / Service Era (e.g. U.S. Army — Vietnam)"
                    value={veteranBranch}
                    onChange={(e) => setVeteranBranch(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                  />
                )}

                <input
                  type="text"
                  placeholder="Funeral Home"
                  value={funeralHome}
                  onChange={(e) => setFuneralHome(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                />

                <input
                  type="text"
                  placeholder="Headstone Epitaph Inscription"
                  value={epitaph}
                  onChange={(e) => setEpitaph(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                />

                <textarea
                  rows={2}
                  placeholder="Public Memorial Biography / Obituary..."
                  value={obituary}
                  onChange={(e) => setObituary(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                />

                {intermentError && (
                  <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 p-2 text-[11px] text-rose-200">
                    {intermentError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingInterment}
                  className="w-full rounded-lg bg-blue-500 hover:bg-blue-400 text-slate-950 font-semibold py-2 transition"
                >
                  {savingInterment ? "Recording..." : "Save Interment & Mark Occupied"}
                </button>
              </form>
            )}

            {plot.interments.length === 0 ? (
              <div className="rounded-xl bg-slate-900/50 border border-slate-800/80 p-6 text-center text-slate-400">
                <BookOpen className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                <p>No interments recorded in {plot.plotNumber}.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Capacity allows up to {plot.capacity} interment(s).
                </p>
              </div>
            ) : (
              plot.interments.map((person) => {
                const isEditing = editingIntermentId === person.id;
                return (
                  <div
                    key={person.id}
                    className={`rounded-xl bg-slate-900/80 border p-3.5 space-y-2 ${
                      isEditing ? "border-blue-400/60" : "border-slate-800"
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleSaveEditInterment(e, person.id)}
                        className="space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-blue-300 text-[11px] uppercase tracking-wider">
                            Edit Burial Record
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingIntermentId(null)}
                            className="text-slate-400 hover:text-white text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              First Name *
                            </label>
                            <input
                              required
                              type="text"
                              value={editInterment.firstName}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  firstName: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Last Name *
                            </label>
                            <input
                              required
                              type="text"
                              value={editInterment.lastName}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  lastName: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Middle Name
                            </label>
                            <input
                              type="text"
                              value={editInterment.middleName}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  middleName: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Maiden Name
                            </label>
                            <input
                              type="text"
                              value={editInterment.maidenName}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  maidenName: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Birth Date
                            </label>
                            <input
                              type="date"
                              value={editInterment.birthDate}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  birthDate: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Passing Date
                            </label>
                            <input
                              type="date"
                              value={editInterment.deathDate}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  deathDate: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Burial Date
                            </label>
                            <input
                              type="date"
                              value={editInterment.burialDate}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  burialDate: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Interment Type
                            </label>
                            <select
                              value={editInterment.intermentType}
                              onChange={(e) =>
                                setEditInterment((p) => ({
                                  ...p,
                                  intermentType: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            >
                              <option value="FULL_BURIAL">
                                Full Casket Burial
                              </option>
                              <option value="CREMATION">
                                Cremation Burial
                              </option>
                              <option value="INURNMENT">Urn Inurnment</option>
                              <option value="ENTOMBMENT">
                                Crypt Entombment
                              </option>
                            </select>
                          </div>
                        </div>

                        <label className="flex items-center gap-2 pt-0.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editInterment.isVeteran}
                            onChange={(e) =>
                              setEditInterment((p) => ({
                                ...p,
                                isVeteran: e.target.checked,
                              }))
                            }
                            className="accent-indigo-500"
                          />
                          <span className="text-slate-200 font-medium">
                            Military Veteran Honor Flag (★)
                          </span>
                        </label>

                        {editInterment.isVeteran && (
                          <input
                            type="text"
                            placeholder="Branch / Service Era"
                            value={editInterment.veteranBranch}
                            onChange={(e) =>
                              setEditInterment((p) => ({
                                ...p,
                                veteranBranch: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                          />
                        )}

                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editInterment.isPublic}
                            onChange={(e) =>
                              setEditInterment((p) => ({
                                ...p,
                                isPublic: e.target.checked,
                              }))
                            }
                            className="accent-emerald-500"
                          />
                          <span className="text-slate-300">
                            Visible on Public Memorial Portal
                          </span>
                        </label>

                        <input
                          type="text"
                          placeholder="Funeral Home"
                          value={editInterment.funeralHome}
                          onChange={(e) =>
                            setEditInterment((p) => ({
                              ...p,
                              funeralHome: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                        />

                        <input
                          type="text"
                          placeholder="Headstone Epitaph Inscription"
                          value={editInterment.epitaph}
                          onChange={(e) =>
                            setEditInterment((p) => ({
                              ...p,
                              epitaph: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                        />

                        <textarea
                          rows={2}
                          placeholder="Public Memorial Biography / Obituary..."
                          value={editInterment.obituary}
                          onChange={(e) =>
                            setEditInterment((p) => ({
                              ...p,
                              obituary: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                        />

                        {editIntermentError && (
                          <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 p-2 text-[11px] text-rose-200">
                            {editIntermentError}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={savingEditInterment}
                            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-slate-950 font-semibold py-1.5 transition cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {savingEditInterment
                                ? "Saving..."
                                : "Save Burial"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingIntermentId(null)}
                            className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-white">
                              {person.firstName}{" "}
                              {person.middleName ? `${person.middleName} ` : ""}
                              {person.lastName}
                              {person.maidenName
                                ? ` (née ${person.maidenName})`
                                : ""}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                              <Calendar className="w-3 h-3" />
                              <span>
                                {person.birthDate || "—"} —{" "}
                                {person.deathDate || "—"}
                              </span>
                              <span className="text-slate-600">•</span>
                              <span>
                                {person.intermentType.replace("_", " ")}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditInterment(person)}
                              className="p-1 rounded-md text-slate-400 hover:text-blue-300 hover:bg-slate-800 transition cursor-pointer"
                              title="Edit burial record"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInterment(person.id)}
                              className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                              title="Remove interment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {person.isVeteran && (
                          <div className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/15 border border-indigo-400/30 px-2 py-0.5 text-[11px] text-indigo-300 font-medium">
                            <Award className="w-3.5 h-3.5" />
                            <span>
                              {person.veteranBranch || "Military Veteran"}
                            </span>
                          </div>
                        )}

                        {person.epitaph && (
                          <blockquote className="italic text-slate-300 border-l-2 border-cyan-500/50 pl-2.5 text-[11.5px]">
                            “{person.epitaph}”
                          </blockquote>
                        )}

                        {person.obituary && (
                          <p className="text-slate-400 leading-relaxed text-[11.5px]">
                            {person.obituary}
                          </p>
                        )}

                        {person.funeralHome && (
                          <div className="text-[10.5px] text-slate-500 pt-1 border-t border-slate-800/80">
                            Arrangements: {person.funeralHome}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "DEEDS" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Right of Interment (ROI) Deeds
              </span>
              <button
                type="button"
                onClick={() => setShowAddDeed((v) => !v)}
                className="flex items-center gap-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-2.5 py-1 text-xs transition"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>{showAddDeed ? "Cancel" : "Issue ROI Deed"}</span>
              </button>
            </div>

            {showAddDeed && (
              <form
                onSubmit={handleCreateDeed}
                className="rounded-xl bg-slate-900 border border-amber-500/40 p-3 space-y-2.5"
              >
                <div className="font-semibold text-amber-300">
                  Issue Right of Interment Certificate
                </div>

                <div>
                  <label className="block text-[10.5px] text-slate-400 mb-0.5">
                    Deed Holder / Family Trust *
                  </label>
                  <input
                    required
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="e.g. Family Trust or Deed Holder"
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Phone
                    </label>
                    <input
                      type="text"
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Email
                    </label>
                    <input
                      type="email"
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Purchase Date
                    </label>
                    <input
                      type="date"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-slate-400 mb-0.5">
                      Consideration ($)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  placeholder="Perpetual care or transfer remarks..."
                  value={deedNotes}
                  onChange={(e) => setDeedNotes(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                />

                <button
                  type="submit"
                  disabled={savingDeed}
                  className="w-full rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-2 transition"
                >
                  {savingDeed ? "Issuing Deed..." : "Issue Certificate & Reserve Plot"}
                </button>
              </form>
            )}

            {plot.deeds.length === 0 ? (
              <div className="rounded-xl bg-slate-900/50 border border-slate-800/80 p-6 text-center text-slate-400">
                <FileCheck2 className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                <p>No active Right of Interment deeds issued.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Listed at ${plot.price.toLocaleString()} perpetual care.
                </p>
              </div>
            ) : (
              plot.deeds.map((deed) => {
                const isEditing = editingDeedId === deed.id;
                return (
                  <div
                    key={deed.id}
                    className={`rounded-xl bg-slate-900/80 border p-3.5 space-y-1.5 ${
                      isEditing ? "border-amber-400/60" : "border-slate-800"
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleSaveEditDeed(e, deed.id)}
                        className="space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-amber-300 text-[11px] uppercase tracking-wider">
                            Edit ROI Deed
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingDeedId(null)}
                            className="text-slate-400 hover:text-white text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Deed Number *
                            </label>
                            <input
                              required
                              type="text"
                              value={editDeed.deedNumber}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  deedNumber: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 font-mono text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Status
                            </label>
                            <select
                              value={editDeed.status}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  status: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            >
                              <option value="ACTIVE">Active</option>
                              <option value="TRANSFERRED">Transferred</option>
                              <option value="REVOKED">Revoked</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10.5px] text-slate-400 mb-0.5">
                            Deed Holder / Family Trust *
                          </label>
                          <input
                            required
                            type="text"
                            value={editDeed.ownerName}
                            onChange={(e) =>
                              setEditDeed((d) => ({
                                ...d,
                                ownerName: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Phone
                            </label>
                            <input
                              type="text"
                              value={editDeed.ownerPhone}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  ownerPhone: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Email
                            </label>
                            <input
                              type="email"
                              value={editDeed.ownerEmail}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  ownerEmail: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Purchase Date
                            </label>
                            <input
                              type="date"
                              value={editDeed.purchaseDate}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  purchaseDate: e.target.value,
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] text-slate-400 mb-0.5">
                              Consideration ($)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={editDeed.purchasePrice}
                              onChange={(e) =>
                                setEditDeed((d) => ({
                                  ...d,
                                  purchasePrice: Number(e.target.value),
                                }))
                              }
                              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10.5px] text-slate-400 mb-0.5">
                            Address
                          </label>
                          <input
                            type="text"
                            placeholder="Owner mailing address (optional)"
                            value={editDeed.ownerAddress}
                            onChange={(e) =>
                              setEditDeed((d) => ({
                                ...d,
                                ownerAddress: e.target.value,
                              }))
                            }
                            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                          />
                        </div>

                        <input
                          type="text"
                          placeholder="Perpetual care or transfer remarks..."
                          value={editDeed.notes}
                          onChange={(e) =>
                            setEditDeed((d) => ({
                              ...d,
                              notes: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-white"
                        />

                        {editDeedError && (
                          <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 p-2 text-[11px] text-rose-200">
                            {editDeedError}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={savingEditDeed}
                            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold py-1.5 transition cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {savingEditDeed ? "Saving..." : "Save Deed"}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingDeedId(null)}
                            className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-[11px] text-amber-300 font-semibold">
                              {deed.deedNumber}
                            </span>
                            <div className="text-sm font-bold text-white">
                              {deed.ownerName}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditDeed(deed)}
                              className="p-1 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition cursor-pointer"
                              title="Edit deed"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDeed(deed.id)}
                              className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                              title="Revoke deed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                          <span>Issued {deed.purchaseDate}</span>
                          <span className="font-semibold text-emerald-400">
                            ${deed.purchasePrice.toLocaleString()}
                          </span>
                        </div>

                        {(deed.ownerPhone || deed.ownerEmail) && (
                          <div className="text-[11px] text-slate-400">
                            {[deed.ownerPhone, deed.ownerEmail]
                              .filter(Boolean)
                              .join(" • ")}
                          </div>
                        )}

                        {deed.ownerAddress && (
                          <div className="text-[11px] text-slate-400">
                            {deed.ownerAddress}
                          </div>
                        )}

                        {deed.notes && (
                          <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-800/80">
                            {deed.notes}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}

            {/* Cemetery Service & Interment Fee Estimator */}
            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3 space-y-2.5 mt-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Service & Interment Fee Estimator
                </span>
                <span className="font-mono text-[10.5px] text-slate-400">
                  Sample Rates
                </span>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Opening & Closing</span>
                  <select
                    value={feeService}
                    onChange={(e) =>
                      setFeeService(
                        e.target.value as
                          | "CASKET"
                          | "CREMAIN"
                          | "DOUBLE_CREMAIN"
                          | "NONE"
                      )
                    }
                    className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-white"
                  >
                    <option value="NONE">None ($0)</option>
                    <option value="CASKET">Casket / Vault ($800)</option>
                    <option value="CREMAIN">Single Cremain ($500)</option>
                    <option value="DOUBLE_CREMAIN">Double Cremains ($600)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-300">Weekend / After 3 PM</span>
                  <select
                    value={feeOvertime}
                    onChange={(e) =>
                      setFeeOvertime(
                        e.target.value as "NONE" | "SAT_AFTER3" | "SUN_HOL"
                      )
                    }
                    className="rounded-md bg-slate-950 border border-slate-700 px-2 py-1 text-white"
                  >
                    <option value="NONE">Weekday Standard ($0)</option>
                    <option value="SAT_AFTER3">Sat or After 3 PM (+$200)</option>
                    <option value="SUN_HOL">Sun or Holiday (+$300)</option>
                  </select>
                </div>

                <label className="flex items-center justify-between cursor-pointer pt-1">
                  <span className="text-slate-300">
                    2nd or 3rd Interment Right (+$450)
                  </span>
                  <input
                    type="checkbox"
                    checked={feeSecondOrThird}
                    onChange={(e) => setFeeSecondOrThird(e.target.checked)}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">
                    Cemetery Association Fee (+$250)
                  </span>
                  <input
                    type="checkbox"
                    checked={feeAssoc}
                    onChange={(e) => setFeeAssoc(e.target.checked)}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">
                    Monument Locating & Staking (+$45)
                  </span>
                  <input
                    type="checkbox"
                    checked={feeStaking}
                    onChange={(e) => setFeeStaking(e.target.checked)}
                    className="accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-300">Deed Transfer (+$50)</span>
                  <input
                    type="checkbox"
                    checked={feeDeedTransfer}
                    onChange={(e) => setFeeDeedTransfer(e.target.checked)}
                    className="accent-emerald-500"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Estimated Service Total{" "}
                  {plot.deeds.length === 0 ? `(+ $${plot.price} Grave)` : ""}
                </span>
                <span className="font-bold text-emerald-400 text-sm">
                  $
                  {(
                    (plot.deeds.length === 0 ? plot.price : 0) +
                    (feeService === "CASKET"
                      ? 800
                      : feeService === "CREMAIN"
                        ? 500
                        : feeService === "DOUBLE_CREMAIN"
                          ? 600
                          : 0) +
                    (feeOvertime === "SAT_AFTER3"
                      ? 200
                      : feeOvertime === "SUN_HOL"
                        ? 300
                        : 0) +
                    (feeSecondOrThird ? 450 : 0) +
                    (feeAssoc ? 250 : 0) +
                    (feeStaking ? 45 : 0) +
                    (feeDeedTransfer ? 50 : 0)
                  ).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
      {/* Full-Screen Photo Lightbox */}
      {lightboxOpen && plot.headstonePhotoUrl && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-700 shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
              <span className="font-mono font-bold text-sm text-white">
                Plot {plot.plotNumber} — {plot.section?.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={plot.headstonePhotoUrl}
              alt={`Plot ${plot.plotNumber}`}
              className="w-full max-h-[78vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </aside>
  );
}
