import React, { useRef, useState } from 'react';
import {
  Check,
  Crown,
  Delete,
  ImagePlus,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { compressAvatarFileToDataUrl } from '../services/firestoreSync';
import {
  AVATAR_PRESETS,
  BANNER_PRESETS,
  resolveAvatarSrc,
  resolveBannerSrc,
} from '../services/storage';
import type { Profile } from '../types';

function PinNumberPad({
  value,
  onChange,
  onComplete,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (fullPin: string) => void;
}) {
  const pushDigit = (digit: string) => {
    if (value.length >= 4) return;
    const next = `${value}${digit}`.slice(0, 4);
    onChange(next);
    if (next.length === 4 && onComplete) {
      onComplete(next);
    }
  };

  return (
    <div className="space-y-3">
      {/* 4-dot PIN Indicator */}
      <div className="flex items-center justify-center gap-3 py-1">
        {[0, 1, 2, 3].map((idx) => {
          const filled = idx < value.length;
          return (
            <span
              key={idx}
              className={`flex h-11 w-11 items-center justify-center rounded-2xl border font-mono text-xl font-bold transition-all ${
                filled
                  ? 'border-p9-accent bg-p9-crimson/40 text-white shadow-sm'
                  : 'border-white/15 bg-[#09090B] text-[#A1A1AA]'
              }`}
            >
              {filled ? '•' : ''}
            </span>
          );
        })}
      </div>

      {/* 0-9 Numeric Keypad */}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => pushDigit(digit)}
            className="tv-focusable rounded-2xl border border-white/10 bg-[#09090B] py-3 text-lg font-bold text-white hover:border-p9-accent hover:bg-p9-crimson/25 active:scale-95"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange('')}
          className="tv-focusable rounded-2xl border border-white/10 bg-[#09090B] py-3 text-xs font-bold uppercase tracking-wider text-[#A1A1AA] hover:border-p9-accent hover:text-white"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={() => pushDigit('0')}
          className="tv-focusable rounded-2xl border border-white/10 bg-[#09090B] py-3 text-lg font-bold text-white hover:border-p9-accent hover:bg-p9-crimson/25 active:scale-95"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => onChange(value.slice(0, -1))}
          aria-label="Backspace PIN digit"
          className="tv-focusable flex items-center justify-center rounded-2xl border border-white/10 bg-[#09090B] py-3 text-[#A1A1AA] hover:border-p9-accent hover:text-white"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

export function ProfileSwitcherModal() {
  const {
    account,
    activeProfile,
    isProfileSwitcherOpen,
    setProfileSwitcherOpen,
    pendingPinProfile,
    requestSwitchProfile,
    submitProfilePin,
    cancelPinPrompt,
    createProfile,
    updateProfile,
    deleteProfile,
    t,
  } = useApp();

  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');

  // Form state for create/edit
  const [formName, setFormName] = useState('');
  const [formAvatarType, setFormAvatarType] = useState<'preset' | 'upload'>('preset');
  const [formAvatarValue, setFormAvatarValue] = useState(AVATAR_PRESETS[1].id);
  const [formBannerType, setFormBannerType] = useState<'preset' | 'upload'>('preset');
  const [formBannerValue, setFormBannerValue] = useState(BANNER_PRESETS[0].id);
  const [formPinAction, setFormPinAction] = useState<'keep' | 'set' | 'remove'>('keep');
  const [formPin, setFormPin] = useState('');
  const [formError, setFormError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  if (!account || !activeProfile) return null;

  // PIN unlock prompt takes precedence when triggered from anywhere
  if (pendingPinProfile) {
    const attemptUnlock = async (pin: string) => {
      const res = await submitProfilePin(pin);
      if (!res.ok) {
        setPinError(res.error || 'Incorrect PIN.');
        setPinEntry('');
      } else {
        setPinEntry('');
        setPinError('');
      }
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#09090B]/95 p-4 backdrop-blur-xl">
        <div className="w-full max-w-sm rounded-3xl border border-p9-crimson bg-[#171116] overflow-hidden shadow-2xl">
          <div className="relative h-24 w-full">
            <img
              src={resolveBannerSrc(pendingPinProfile)}
              alt=""
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#171116] via-[#171116]/40 to-transparent" />
            <button
              type="button"
              onClick={() => {
                setPinEntry('');
                setPinError('');
                cancelPinPrompt();
              }}
              className="tv-focusable absolute top-3 right-3 rounded-xl bg-[#09090B]/75 p-1.5 text-[#A1A1AA] hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="-mt-10 px-6 pb-6">
            <div className="flex flex-col items-center text-center">
              <img
                src={resolveAvatarSrc(pendingPinProfile)}
                alt={pendingPinProfile.name}
                className="relative h-20 w-20 rounded-full object-cover ring-4 ring-[#171116] shadow-xl"
              />
              <div className="mt-2.5 flex items-center gap-2">
                <Lock className="h-4 w-4 text-p9-accent" />
                <p className="text-lg font-bold text-white">{pendingPinProfile.name}</p>
              </div>
              <p className="text-xs text-[#A1A1AA]">Tap your 4-digit numeric PIN</p>
            </div>

            <div className="mt-4 space-y-3">
              <PinNumberPad
                value={pinEntry}
                onChange={(next) => {
                  setPinError('');
                  setPinEntry(next);
                }}
                onComplete={(full) => {
                  void attemptUnlock(full);
                }}
              />
              {pinError && (
                <p className="text-center text-xs font-semibold text-p9-accent">{pinError}</p>
              )}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPinEntry('');
                    setPinError('');
                    cancelPinPrompt();
                  }}
                  className="tv-focusable flex-1 rounded-xl border border-white/15 bg-[#09090B] py-2.5 text-sm font-semibold text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pinEntry.length !== 4}
                  onClick={() => void attemptUnlock(pinEntry)}
                  className="tv-focusable flex-1 rounded-xl bg-p9-accent py-2.5 text-sm font-bold text-white disabled:opacity-40"
                >
                  Unlock
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isProfileSwitcherOpen) return null;

  const canAddMore = true;

  const openCreate = () => {
    setFormName('');
    setFormAvatarType('preset');
    setFormAvatarValue(AVATAR_PRESETS[account.profiles.length % AVATAR_PRESETS.length].id);
    setFormBannerType('preset');
    setFormBannerValue(BANNER_PRESETS[account.profiles.length % BANNER_PRESETS.length].id);
    setFormPinAction('set');
    setFormPin('');
    setFormError('');
    setEditingProfile(null);
    setMode('create');
  };

  const openEdit = (profile: Profile) => {
    setFormName(profile.name);
    setFormAvatarType(profile.avatarType);
    setFormAvatarValue(profile.avatarValue);
    setFormBannerType(profile.bannerType || 'preset');
    setFormBannerValue(
      profile.bannerValue || (profile.isMain ? BANNER_PRESETS[0].id : BANNER_PRESETS[1].id)
    );
    setFormPinAction(profile.pinEnabled ? 'keep' : 'set');
    setFormPin('');
    setFormError('');
    setEditingProfile(profile);
    setMode('edit');
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'banner'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Please select a PNG, JPG, WEBP, or animated GIF file.');
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setFormError('File must be under 2.5 MB.');
      return;
    }
    try {
      const optimized = await compressAvatarFileToDataUrl(file);
      if (target === 'avatar') {
        setFormAvatarType('upload');
        setFormAvatarValue(optimized);
      } else {
        setFormBannerType('upload');
        setFormBannerValue(optimized);
      }
      setFormError('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process selected image.');
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'create') {
      const res = await createProfile({
        name: formName,
        avatarType: formAvatarType,
        avatarValue: formAvatarValue,
        bannerType: formBannerType,
        bannerValue: formBannerValue,
        pin: formPin || undefined,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not create profile.');
        return;
      }
      setMode('list');
    } else if (mode === 'edit' && editingProfile) {
      const res = await updateProfile(editingProfile.id, {
        name: formName,
        avatarType: formAvatarType,
        avatarValue: formAvatarValue,
        bannerType: formBannerType,
        bannerValue: formBannerValue,
        pinAction: formPinAction,
        newPin: formPin,
      });
      if (!res.ok) {
        setFormError(res.error || 'Could not update profile.');
        return;
      }
      setMode('list');
    }
  };

  const previewAvatarSrc =
    formAvatarType === 'upload'
      ? formAvatarValue
      : AVATAR_PRESETS.find((p) => p.id === formAvatarValue)?.dataUrl || AVATAR_PRESETS[0].dataUrl;

  const previewBannerSrc =
    formBannerType === 'upload'
      ? formBannerValue
      : BANNER_PRESETS.find((b) => b.id === formBannerValue)?.dataUrl || BANNER_PRESETS[0].dataUrl;

  return (
    <div className="fixed inset-0 z-50 flex min-h-screen w-screen flex-col overflow-y-auto bg-[#09090B] text-white">
      {/* Ambient crimson glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 -top-32 h-96 bg-gradient-to-b from-p9-crimson/30 to-transparent blur-3xl"
      />

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between px-5 py-6 sm:px-10 sm:py-10">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-p9-accent/40 bg-p9-crimson/30 text-p9-accent">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                {mode === 'list'
                  ? t('switcher.title')
                  : mode === 'create'
                  ? t('switcher.addProfile')
                  : `Edit Profile: ${editingProfile?.name}`}
              </h2>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                {t('switcher.unlimitedHint')} ({account.profiles.length})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode('list');
              setProfileSwitcherOpen(false);
            }}
            className="tv-focusable rounded-2xl border border-white/10 bg-[#171116] p-2.5 text-[#A1A1AA] hover:border-p9-accent hover:text-white"
            aria-label="Close profile switcher"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === 'list' ? (
          <>
            <div className="my-auto py-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {account.profiles.map((profile) => {
                const isActive = profile.id === activeProfile.id;
                const savedCount = profile.myList.length;

                return (
                  <div
                    key={profile.id}
                    className={`group relative flex flex-col overflow-hidden rounded-3xl transition-all ${
                      isActive
                        ? 'glass-panel border-p9-accent shadow-crimson-glow'
                        : 'glass-card hover:border-p9-accent/60'
                    }`}
                  >
                    {/* Banner Behind PFP */}
                    <div className="relative h-28 w-full overflow-hidden">
                      <img
                        src={resolveBannerSrc(profile)}
                        alt={`${profile.name} banner`}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#171116] via-[#171116]/35 to-transparent" />

                      {profile.isMain && (
                        <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-[#09090B]/80 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 backdrop-blur-md">
                          <Crown className="h-3 w-3" />
                          MAIN
                        </span>
                      )}

                      {profile.pinEnabled && (
                        <span
                          title="PIN Locked"
                          className="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-[#09090B]/80 text-p9-accent backdrop-blur-md"
                        >
                          <Lock className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>

                    {/* Profile Avatar & Enter Button */}
                    <div className="relative -mt-12 flex flex-1 flex-col items-center px-5 pb-5 text-center">
                      <button
                        type="button"
                        onClick={() => requestSwitchProfile(profile.id)}
                        className="tv-focusable flex flex-col items-center rounded-3xl p-1"
                      >
                        <div className="relative">
                          <img
                            src={resolveAvatarSrc(profile)}
                            alt={profile.name}
                            className={`h-24 w-24 rounded-full object-cover ring-4 ${
                              isActive
                                ? 'ring-p9-accent'
                                : 'ring-[#171116] group-hover:ring-p9-accent/70'
                            } shadow-2xl`}
                          />
                          {isActive && (
                            <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-p9-accent text-white shadow-lg ring-2 ring-[#171116]">
                              <Check className="h-4 w-4" />
                            </span>
                          )}
                        </div>

                        <span className="mt-3 text-lg font-extrabold text-white">
                          {profile.name}
                        </span>
                      </button>

                      <p className="mt-0.5 text-xs text-[#A1A1AA]">
                        {profile.isMain
                          ? 'Account Owner'
                          : profile.pinEnabled
                          ? '4-Digit PIN Locked'
                          : 'Standard Profile'}{' '}
                        • {savedCount} saved
                      </p>

                      <div className="mt-4 flex w-full items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => requestSwitchProfile(profile.id)}
                          className="tv-focusable flex-1 rounded-xl bg-p9-accent py-2 text-xs font-bold text-white hover:brightness-110"
                        >
                          {isActive ? 'Enter Profile' : profile.pinEnabled ? 'Unlock' : 'Switch'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(profile)}
                          className="tv-focusable inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-semibold text-white hover:border-p9-accent/60"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {!profile.isMain && (
                          <button
                            type="button"
                            onClick={() => deleteProfile(profile.id)}
                            aria-label={`Delete ${profile.name}`}
                            className="tv-focusable rounded-xl border border-white/10 bg-[#09090B] p-2 text-[#A1A1AA] hover:border-p9-accent hover:text-p9-accent"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {canAddMore && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="tv-focusable glass-card flex min-h-[260px] flex-col items-center justify-center rounded-3xl border border-dashed border-white/20 p-6 text-center hover:border-p9-accent/80"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-p9-accent/60 bg-p9-crimson/25 text-p9-accent">
                    <Plus className="h-8 w-8" />
                  </span>
                  <span className="mt-3 text-base font-bold text-white">{t('switcher.addProfile')}</span>
                  <span className="mt-1 text-xs text-[#A1A1AA]">
                    Unlimited profiles • Custom banner, GIF avatar &amp; PIN
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-[#A1A1AA]">
              <span>
                Custom banners &amp; animated GIFs supported • 4-digit numeric PIN lock ready
              </span>
              <button
                type="button"
                onClick={() => setProfileSwitcherOpen(false)}
                className="tv-focusable glass-pill rounded-xl px-5 py-2 text-xs font-semibold text-white"
              >
                {t('switcher.done')}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSaveForm} className="my-auto py-6 space-y-6">
            {/* Live Card Preview with Banner + PFP */}
            <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#171116]">
              <div className="relative h-36 sm:h-44 w-full overflow-hidden">
                <img
                  src={previewBannerSrc}
                  alt="Banner preview"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#171116] via-[#171116]/30 to-transparent" />
                <input
                  ref={bannerInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleImageUpload(e, 'banner')}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="tv-focusable absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090B]/80 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md hover:border-p9-accent"
                >
                  <ImagePlus className="h-4 w-4 text-p9-accent" />
                  Upload Banner / GIF
                </button>
              </div>

              <div className="-mt-12 flex flex-wrap items-end justify-between gap-4 px-6 pb-5">
                <div className="flex items-end gap-4">
                  <img
                    src={previewAvatarSrc}
                    alt="Avatar preview"
                    className="relative h-24 w-24 rounded-full object-cover ring-4 ring-[#171116] shadow-xl"
                  />
                  <div className="pb-1">
                    <p className="text-lg font-bold text-white">
                      {formName.trim() || 'Profile Preview'}
                    </p>
                    <p className="text-xs text-[#A1A1AA]">Live Banner &amp; Avatar Preview</p>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => handleImageUpload(e, 'avatar')}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="tv-focusable inline-flex items-center gap-2 rounded-xl border border-p9-accent/40 bg-p9-crimson/30 px-4 py-2 text-xs font-semibold text-white hover:bg-p9-crimson/50"
                >
                  <ImagePlus className="h-4 w-4 text-p9-accent" />
                  Upload Avatar / GIF
                </button>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-5 rounded-3xl border border-white/10 bg-[#171116] p-5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Profile Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Living Room TV"
                    className="tv-focusable mt-1.5 w-full rounded-xl border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Choose Banner Theme (or upload above)
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {BANNER_PRESETS.map((bp) => {
                      const selected =
                        formBannerType === 'preset' && formBannerValue === bp.id;
                      return (
                        <button
                          key={bp.id}
                          type="button"
                          onClick={() => {
                            setFormBannerType('preset');
                            setFormBannerValue(bp.id);
                          }}
                          title={bp.label}
                          className={`tv-focusable overflow-hidden rounded-xl border ${
                            selected
                              ? 'border-p9-accent ring-2 ring-p9-accent'
                              : 'border-white/10 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img src={bp.dataUrl} alt={bp.label} className="h-10 w-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                    Choose Built-In Avatar Preset
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2.5">
                    {AVATAR_PRESETS.map((preset) => {
                      const selected =
                        formAvatarType === 'preset' && formAvatarValue === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setFormAvatarType('preset');
                            setFormAvatarValue(preset.id);
                          }}
                          className={`tv-focusable rounded-full p-0.5 ${
                            selected ? 'ring-2 ring-p9-accent' : 'opacity-75 hover:opacity-100'
                          }`}
                          title={preset.label}
                        >
                          <img
                            src={preset.dataUrl}
                            alt={preset.label}
                            className="h-11 w-11 rounded-full"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-white/10 bg-[#171116] p-5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  <KeyRound className="h-3.5 w-3.5 text-p9-accent" />
                  <span>Optional 4-Digit Numeric PIN</span>
                </div>

                {mode === 'edit' && editingProfile?.pinEnabled && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(['keep', 'set', 'remove'] as const).map((act) => (
                      <button
                        key={act}
                        type="button"
                        onClick={() => setFormPinAction(act)}
                        className={`tv-focusable rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          formPinAction === act
                            ? 'bg-p9-accent text-white'
                            : 'bg-[#09090B] text-[#A1A1AA]'
                        }`}
                      >
                        {act === 'keep'
                          ? 'Keep Existing PIN'
                          : act === 'set'
                          ? 'Change PIN'
                          : 'Remove PIN'}
                      </button>
                    ))}
                  </div>
                )}

                {(mode === 'create' || !editingProfile?.pinEnabled || formPinAction === 'set') && (
                  <div className="mt-3">
                    <p className="mb-2 text-xs text-[#A1A1AA]">
                      Tap 4 digits (0–9 only), or leave empty for no PIN:
                    </p>
                    <PinNumberPad
                      value={formPin}
                      onChange={(next) => setFormPin(next.replace(/\D/g, '').slice(0, 4))}
                    />
                  </div>
                )}
              </div>
            </div>

            {formError && <p className="text-sm font-medium text-p9-accent">{formError}</p>}

            <div className="flex justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setMode('list')}
                className="tv-focusable rounded-xl border border-white/15 bg-[#171116] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Back
              </button>
              <button
                type="submit"
                className="tv-focusable rounded-xl bg-p9-accent px-6 py-2.5 text-sm font-bold text-white"
              >
                {mode === 'create' ? 'Create Profile' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
