import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Upload,
  Sparkles,
  CheckCircle2,
  Lock,
  ArrowRight,
  X,
  AlertCircle,
  Search,
} from 'lucide-react';
import {
  CAMPUS_ZONES,
  ITEM_CATEGORIES,
  type AppPage,
  type ItemCategory,
  type UserProfile,
} from '../types';
import { uploadItemImage, type UploadedImageResult } from '../lib/api';
import {
  submitItemReportWithAiWorkflow,
  type SubmitReportOutcome,
} from '../lib/firestoreService';
import { AiScanningOverlay, APPLE_EASE, MagneticButton } from '../components/MotionPrimitives';

interface ReportItemPageProps {
  mode: 'lost' | 'found';
  profile: UserProfile | null;
  isEmailVerified: boolean;
  onReportCreated: () => Promise<void>;
  onNavigate: (page: AppPage) => void;
}

const SCAN_STEPS = [
  'Analyzing photograph & attributes',
  'Securing private verification details',
  'Scoring campus matches',
];

export function ReportItemPage({
  mode,
  profile,
  isEmailVerified,
  onReportCreated,
  onNavigate,
}: ReportItemPageProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [campusZone, setCampusZone] = useState(CAMPUS_ZONES[0]);
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState(todayStr);
  const [eventTime, setEventTime] = useState('14:00');
  const [description, setDescription] = useState('');
  const [hiddenMarks, setHiddenMarks] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadedImage, setUploadedImage] = useState<UploadedImageResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scanStage, setScanStage] = useState(0);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState<SubmitReportOutcome | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOutcome(null);
    setError('');
    setTitle('');
    setLocation('');
    setDescription('');
    setHiddenMarks('');
    setImageUrl('');
    setUploadedImage(null);
  }, [mode]);

  useEffect(() => {
    if (!submitting) {
      setScanStage(0);
      return;
    }
    const t1 = setTimeout(() => setScanStage(1), 1100);
    const t2 = setTimeout(() => setScanStage(2), 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [submitting]);

  const processFile = async (file: File) => {
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported file format. Please upload a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Image exceeds the 4 MB size limit. Please choose a smaller photograph.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadItemImage(file);
      setUploadedImage(uploaded);
      setImageUrl(uploaded.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      setError('Please sign in first.');
      return;
    }
    if (!isEmailVerified) {
      setError('Please verify your email address before submitting a report.');
      return;
    }
    if (title.trim().length < 2) {
      setError('Please enter a clear item name.');
      return;
    }
    if (description.trim().length < 5) {
      setError('Please add a brief description of the item.');
      return;
    }
    if (location.trim().length < 2) {
      setError('Please specify the exact room or spot.');
      return;
    }

    setError('');
    setSubmitting(true);
    setScanStage(0);

    try {
      const result = await submitItemReportWithAiWorkflow(
        {
          type: mode,
          title,
          category,
          description,
          location,
          campusZone,
          eventDate,
          eventTime,
          imageUrl,
          uploadedImage,
          hiddenIdentifyingMarks: hiddenMarks,
        },
        profile
      );
      await onReportCreated();
      setOutcome(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (outcome) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: APPLE_EASE }}
        className="max-w-2xl mx-auto apple-card rounded-[28px] p-8 sm:p-10"
      >
        <div className="w-12 h-12 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-[#1D7A38] dark:text-[#30D158] flex items-center justify-center mb-6">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
          {mode === 'found' ? 'Found item submitted.' : 'Lost report active.'}
        </h1>
        <p className="text-sm text-[#1D1D1F] dark:text-[#E5E5EA] leading-relaxed mb-2">
          {mode === 'found'
            ? 'Thank you for helping someone recover their belongings. We will notify you if someone claims this item.'
            : `We're actively scanning turned-in items for "${outcome.report.title}". You will be notified as soon as a potential match is identified.`}
        </p>
        <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mb-7">
          Item: <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">{outcome.report.title}</strong> · Track status
          anytime under Live Recovery Tracking.
        </p>

        <div className="rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-transparent dark:border-white/[0.06] p-6 space-y-4 mb-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF]">
            <Sparkles className="w-4 h-4" />
            AI Mediator Intake Summary
          </div>
          {outcome.report.aiSummary && (
            <p className="text-sm text-[#1D1D1F] dark:text-[#E5E5EA] leading-relaxed">{outcome.report.aiSummary}</p>
          )}
          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-[#86868B] dark:text-[#A1A1A6]">
              {mode === 'found' ? 'Matching Lost Reports Found' : 'Matching Found Items'}
            </span>
            <span className="font-mono font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
              {outcome.matchesCreated > 0
                ? `${outcome.matchesCreated} identified (Top ${outcome.topConfidence}%)`
                : '0 immediate — monitoring automatically'}
            </span>
          </div>
          {outcome.matchingEngine === 'deterministic-fallback' && (
            <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">
              Matching mode: Structured multi-signal scoring (category, keywords, location &amp; timeline).
            </p>
          )}
          {outcome.aiWarning && (
            <p className="text-xs text-[#B45309] dark:text-[#FFB340]">Note: {outcome.aiWarning}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === 'lost' && outcome.matchesCreated > 0 ? (
            <MagneticButton
              onClick={() => onNavigate('matches')}
              className="apple-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
            >
              Review Potential Matches
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </MagneticButton>
          ) : (
            <MagneticButton
              onClick={() => onNavigate('dashboard')}
              className="apple-btn-dark inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full cursor-pointer"
            >
              Open Live Recovery Tracking
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </MagneticButton>
          )}
          {mode === 'lost' && (
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer"
            >
              <Search className="w-4 h-4 text-[#86868B] dark:text-[#A1A1A6] btn-icon" />
              Search Found Items
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOutcome(null);
              setTitle('');
              setLocation('');
              setDescription('');
              setHiddenMarks('');
              setImageUrl('');
              setUploadedImage(null);
            }}
            className="apple-btn px-5 py-2.5 text-sm font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] rounded-full cursor-pointer"
          >
            Submit Another
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] mb-1.5">
            {mode === 'found' ? 'Finder Workflow · Returning Someone Else’s Item' : 'Owner Workflow · Recovering Your Belonging'}
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            {mode === 'found' ? 'I Found Something' : 'I Lost Something'}
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1.5 max-w-xl">
            {mode === 'found'
              ? 'Upload a photo and where you found the item. Retrace AI compares it with lost reports and keeps private verification marks hidden from claimants.'
              : 'Describe your missing belonging and last-known location. Retrace AI scans turned-in items automatically and alerts you when a match appears.'}
          </p>
        </div>

        {mode === 'lost' && (
          <button
            type="button"
            onClick={() => onNavigate('search')}
            className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#86868B] dark:text-[#A1A1A6] btn-icon" />
            Search Found Items
          </button>
        )}
      </div>

      {error && (
        <div className="mb-5 p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-sm text-[#B91C1C] dark:text-[#FF6961] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="apple-card rounded-[26px] p-6 sm:p-9 space-y-7"
      >
        {/* Drag-and-Drop Apple Photo Uploader */}
        <div>
          <label className="block text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
            Photograph {mode === 'found' ? '(Recommended)' : '(Optional)'}
          </label>
          {imageUrl ? (
            <div className="apple-img-container relative rounded-2xl overflow-hidden border border-black/[0.08] dark:border-white/[0.1] bg-[#F5F5F7] dark:bg-[#1C1C1F] max-w-md shadow-xs">
              <img
                src={imageUrl}
                alt="Uploaded item preview"
                className="w-full h-56 object-cover apple-img-zoom"
              />
              <button
                type="button"
                onClick={() => {
                  setImageUrl('');
                  setUploadedImage(null);
                }}
                className="apple-btn absolute top-3 right-3 w-8 h-8 rounded-full bg-black/65 backdrop-blur text-white hover:bg-black flex items-center justify-center cursor-pointer"
                aria-label="Remove uploaded image"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`group apple-card-subtle-hover rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer ${
                dragActive
                  ? 'border-[#0071E3] dark:border-[#0A84FF] bg-[#0071E3]/[0.05] dark:bg-[#0A84FF]/10'
                  : 'border-[#D2D2D7] dark:border-white/[0.14] bg-[#F5F5F7]/70 dark:bg-[#1C1C1F]/70 hover:bg-[#F5F5F7] dark:hover:bg-[#1C1C1F] hover:border-[#0071E3]/40 dark:hover:border-[#0A84FF]/50'
              }`}
            >
              <div className="w-11 h-11 rounded-2xl bg-white dark:bg-[#252528] shadow-xs border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center mx-auto mb-3 text-[#0071E3] dark:text-[#0A84FF] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-0.5 group-hover:scale-105">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {uploadingPhoto
                  ? 'Optimizing & uploading photo...'
                  : 'Drag and drop a photo here, or click to browse'}
              </p>
              <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-1">
                JPEG, PNG, or WebP up to 4 MB · Analyzed automatically for visual matching
              </p>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Item Name & Category */}
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">Item Name</label>
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                mode === 'found'
                  ? 'e.g., Matte Black 14-inch Laptop'
                  : 'e.g., Black Dell 14-inch Laptop'
              }
              className="apple-input px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="apple-input px-3.5 py-2.5 text-sm"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Location & Time */}
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
              Campus / Venue Zone
            </label>
            <select
              value={campusZone}
              onChange={(e) => setCampusZone(e.target.value)}
              className="apple-input px-3.5 py-2.5 text-sm"
            >
              {CAMPUS_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
              {mode === 'found' ? 'Exact Spot Found' : 'Last-Seen Location'}
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., 2nd Floor East Study Tables"
              className="apple-input px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
              {mode === 'found' ? 'Date Found' : 'Date Lost'}
            </label>
            <input
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="apple-input px-3.5 py-2.5 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
              Approximate Time
            </label>
            <input
              type="time"
              required
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              className="apple-input px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
            Public Description
          </label>
          <textarea
            required
            rows={4}
            maxLength={1200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              mode === 'found'
                ? 'Describe general appearance (color, size, type) without revealing secret marks.'
                : 'Describe color, brand, case or accessories, and when you noticed it missing.'
            }
            className="apple-input px-3.5 py-2.5 text-sm"
          />
        </div>

        {/* Private Verification Vault */}
        <div className="p-5 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-transparent dark:border-white/[0.06]">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
            <Lock className="w-3.5 h-3.5 text-[#0071E3] dark:text-[#0A84FF]" />
            {mode === 'found'
              ? 'Private Identifying Marks (Never Shown Publicly)'
              : 'Distinctive Proof Details (Optional)'}
          </div>
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] leading-relaxed mb-3">
            Stickers, scratches, embossed initials, or accessories inside. Stored privately for AI
            ownership verification.
          </p>
          <textarea
            rows={2}
            maxLength={600}
            value={hiddenMarks}
            onChange={(e) => setHiddenMarks(e.target.value)}
            placeholder="e.g., ACM Hackathon 2026 sticker underneath, subtle corner scuff, USB-C adapter..."
            className="apple-input px-3.5 py-2.5 text-sm"
          />
        </div>

        {submitting && (
          <AiScanningOverlay activeStep={scanStage} steps={SCAN_STEPS} />
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="apple-btn px-4 py-2.5 text-sm font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] rounded-full cursor-pointer"
          >
            Cancel
          </button>
          <MagneticButton
            type="submit"
            disabled={submitting || uploadingPhoto}
            className="apple-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 btn-icon" />
            {submitting
              ? 'Analyzing & Matching...'
              : mode === 'found'
              ? 'Submit Found Item'
              : 'Submit Lost Report'}
          </MagneticButton>
        </div>
      </form>
    </div>
  );
}
