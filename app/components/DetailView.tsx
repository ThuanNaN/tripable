'use client';

// Province / district / island detail view. Renders the back button + tags, then one of three bodies depending on
// state: the pending upload form (a photo was just selected), a saved check-in (checkedView) or the drop-to-checkin
// prompt (dropView). Ported from the prototype's renderDetail()/pendingForm()/checkedView()/dropView() block.
// Only the gps *label* is ever written — coordinates are read client-side then discarded, so this component
// never sees them.

import React, { useEffect, useId, useRef, useState } from 'react';
import type { AppState, PendingFile } from '../lib/app-state';
import type { CheckInRecord, EffectiveRecord } from '../lib/types';
import type { DistUnit, Island, Province } from '../lib/types';
import type { AssetsApi } from '../lib/store';
import { GPS_TAG, ISL_INFO, REG } from '../lib/constants';
import { Icon } from './ui/icons';
import DocOverlay, { type DocKind } from './DocOverlay';

const fmtDate = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export interface DetailViewProps {
  state: AppState;
  unit: Province | DistUnit | Island;
  effective?: EffectiveRecord; // undefined => not yet unlocked
  pending: PendingFile | null;
  confirmDel: boolean;
  assets: AssetsApi | null;
  needConsent: boolean; // true unless the user has already accepted the current policy version
  onPickFile: (unitId: string, file: File, replace: boolean) => void;
  onSubmit: (p: PendingFile) => void;
  onCancelPending: () => void;
  onSaveField: (key: string, patch: Partial<CheckInRecord>) => Promise<void> | void;
  onRequestDelete: (key: string) => void; // arm the delete confirmation
  onCancelDelete: () => void;
  onRemoveCheckin: (key: string) => void;
  onDownloadPhoto: (ck: CheckInRecord, unitId: string) => void;
  onShowDistricts: (provinceId: string) => void;
  onShowProvince: (provinceId: string) => void;
  onClearErr: () => void;
  onClose: () => void;
}

export default function DetailView({
  state, unit, effective, pending, confirmDel, assets, needConsent,
  onPickFile, onSubmit, onCancelPending, onSaveField, onRequestDelete, onCancelDelete, onRemoveCheckin, onDownloadPhoto,
  onShowDistricts, onShowProvince, onClearErr, onClose,
}: DetailViewProps) {
  const isDist = 'isDist' in unit && !!unit.isDist;
  const isIsland = 'parent' in unit;
  const mergedParts = state.map === '34' && !isIsland && !isDist ? (unit as Province).parts : undefined;
  const partNames = !isIsland && !isDist ? (unit as Province).partNames : undefined;
  const mergedNames = isDist ? (unit as DistUnit).names : undefined;
  const region = !isIsland && !isDist ? (unit as Province).region : undefined;
  const regionMeta = region ? REG[region] : undefined;

  return (
    <div className="detail">
      <button type="button" className="back" onClick={onClose}>
        <Icon name="back" /> Quay lại
      </button>

      <div className="dh">
        <h3>{unit.name}</h3>
        <div className="tags">
          {regionMeta && (
            <span className="tag" style={{ '--c': `var(${regionMeta.c})` } as React.CSSProperties}>
              <i aria-hidden="true" />
              {regionMeta.s}
            </span>
          )}
          {!isIsland && !isDist && (unit as Province).city ? <span className="tag">Thành phố trực thuộc trung ương</span> : null}
          {isDist && <span className="tag">{(unit as DistUnit).type}</span>}
          {isDist && (unit as DistUnit).pname && <span className="tag">{(unit as DistUnit).pname}</span>}
          {isIsland && <span className="tag">Điểm đặc biệt</span>}
          <span className={`tag${effective ? ' ok' : ''}`}>{effective ? 'Đã mở khóa' : 'Chưa mở khóa'}</span>
        </div>
      </div>

      {isIsland && ISL_INFO[unit.id] && <p className="hint">{ISL_INFO[unit.id]}</p>}
      {mergedParts && mergedParts.length > 1 && (
        <p className="hint">Gộp từ: {(unit as Province).partNames?.join(', ')}.</p>
      )}
      {!isIsland && !isDist && !(mergedParts && mergedParts.length > 1) && partNames?.[0] && partNames[0] !== unit.name && (
        <p className="hint">Tên cũ: {partNames[0]}.</p>
      )}
      {mergedNames && mergedNames.length > 1 && (
        <p className="hint">Bản đồ chưa tách riêng {mergedNames.join(' và ')}. Check-in tại đây tính cho cả hai.</p>
      )}
      {effective?._viaDist && (
        <p className="hint">
          Mở khóa từ check-in cấp huyện{effective.dname ? `: ${effective.dname}` : ''}. Mọi chỉnh sửa hoặc xóa sẽ áp dụng cho check-in đó.
        </p>
      )}
      {effective?._from && (
        <p className="hint">
          Ghi nhận từ tỉnh cũ: {effective._from}. Mọi chỉnh sửa hoặc xóa sẽ áp dụng cho check-in đó.
        </p>
      )}

      {isDist && (unit as DistUnit).p && (
        <div className="row">
          <button type="button" className="btn sm" onClick={() => onShowProvince((unit as DistUnit).p!)}>
            Xem tỉnh {(unit as DistUnit).pname ?? (unit as DistUnit).p}
          </button>
        </div>
      )}
      {!isDist && !isIsland && state.map === '63' && (
        <div className="row">
          <button type="button" className="btn sm" onClick={() => onShowDistricts(unit.id)}>Xem các huyện</button>
        </div>
      )}

      {state.err && (
        <div className="alert alert-row" role="alert">
          <span>{state.err}</span>
          <button type="button" className="err-close" aria-label="Đóng thông báo lỗi" onClick={onClearErr}>&times;</button>
        </div>
      )}

      {pending && pending.id === unit.id ? (
        <PendingForm
          key={`${pending.id}-${pending.stamp}`}
          unit={unit}
          P={pending}
          needConsent={needConsent}
          onSubmit={onSubmit}
          onCancel={onCancelPending}
        />
      ) : effective ? (
        <CheckedView
          key={`${unit.id}-${effective._key}`}
          unit={unit}
          ck={effective}
          confirmDel={confirmDel}
          assets={assets}
          onPickFile={onPickFile}
          onSaveField={onSaveField}
          onRequestDelete={onRequestDelete}
          onCancelDelete={onCancelDelete}
          onRemoveCheckin={onRemoveCheckin}
          onDownloadPhoto={onDownloadPhoto}
          liveMode={state.mode === 'live' && !state.demo}
        />
      ) : (
        <DropView
          unit={unit}
          mergedParts={mergedParts}
          onPickFile={onPickFile}
          guestOrDemo={state.mode !== 'live' || state.demo}
          isDemo={state.demo}
        />
      )}
    </div>
  );
}

function PendingForm({
  unit,
  P,
  needConsent,
  onSubmit,
  onCancel,
}: {
  unit: Province | DistUnit | Island;
  P: PendingFile;
  needConsent: boolean;
  onSubmit: (p: PendingFile) => void;
  onCancel: () => void;
}) {
  const [rating, setRating] = useState(P.rating);
  const [note, setNote] = useState(P.note);
  const [agree, setAgree] = useState(P.agree);
  const [doc, setDoc] = useState<DocKind | null>(null);
  const agreeId = useId();

  return (
    <div className="detail">
      <figure className="photo">
        <img src={P.url} alt={`Ảnh sắp dùng để check-in tại ${unit.name}`} />
      </figure>
      <dl className="dl">
        <dt>Ngày chụp</dt>
        <dd>{P.exif.date ? fmtDate(P.exif.date) : 'Không có trong ảnh, sẽ dùng hôm nay'}</dd>
        <dt>Tệp</dt>
        <dd>{P.file.name}</dd>
      </dl>
      <div className="tag-wrap">
        <span className={`tag ${GPS_TAG[P.gps.status][1]}`}>{GPS_TAG[P.gps.status][0]}</span>
        <p className="hint">{P.gps.text}</p>
      </div>

      <h2>Đánh giá</h2>
      <Stars value={rating} onSet={setRating} />

      <h2>Ghi chú</h2>
      <textarea
        className="note"
        aria-label="Ghi chú chuyến đi"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú ngắn về chuyến đi (không bắt buộc)"
      />

      {needConsent && (
        <div className="agree">
          <input id={agreeId} type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            <label htmlFor={agreeId}>Tôi đã đọc </label>
            <button type="button" onClick={() => setDoc('privacy')}>Chính sách quyền riêng tư</button>
            <label htmlFor={agreeId}> và </label>
            <button type="button" onClick={() => setDoc('terms')}>Điều khoản sử dụng</button>
            <label htmlFor={agreeId}>, và xác nhận tôi có quyền tải ảnh này lên.</label>
          </span>
        </div>
      )}

      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={P.busy || (needConsent && !agree)}
          onClick={() => onSubmit({ ...P, rating, note, agree })}
        >
          <Icon name="check" /> {P.busy ? 'Đang lưu…' : P.replace ? 'Lưu ảnh mới' : `Mở khóa ${unit.name}`}
        </button>
        <button type="button" className="btn" disabled={P.busy} onClick={onCancel}>Hủy</button>
      </div>

      {doc && <DocOverlay kind={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

function CheckedView({
  unit,
  ck,
  confirmDel,
  assets,
  onPickFile,
  onSaveField,
  onRequestDelete,
  onCancelDelete,
  onRemoveCheckin,
  onDownloadPhoto,
  liveMode,
}: {
  unit: Province | DistUnit | Island;
  ck: EffectiveRecord;
  confirmDel: boolean;
  assets: AssetsApi | null;
  onPickFile: (unitId: string, file: File, replace: boolean) => void;
  onSaveField: (key: string, patch: Partial<CheckInRecord>) => Promise<void> | void;
  onRequestDelete: (key: string) => void;
  onCancelDelete: () => void;
  onRemoveCheckin: (key: string) => void;
  onDownloadPhoto: (ck: CheckInRecord, unitId: string) => void;
  liveMode: boolean;
}) {
  const [note, setNote] = useState(ck.note ?? '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimer = useRef<number | null>(null);
  const pendingNote = useRef<string | null>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  // Keyed by asset id so switching check-ins resets the load state without a
  // synchronous setState in the effect.
  const [photo, setPhoto] = useState<{ id: string; url: string | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!ck.assetId || !assets) return;
    let cancelled = false;
    assets
      .open(ck.assetId)
      .then((url) => { if (!cancelled) setPhoto({ id: ck.assetId!, url, failed: false }); })
      .catch(() => { if (!cancelled) setPhoto({ id: ck.assetId!, url: null, failed: true }); });
    return () => { cancelled = true; };
  }, [ck.assetId, assets]);

  const flushNote = () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (pendingNote.current !== null) {
      const val = pendingNote.current;
      pendingNote.current = null;
      void onSaveField(ck._key, { note: val });
      setSaveState('saved');
    }
  };

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      if (pendingNote.current !== null) {
        void onSaveField(ck._key, { note: pendingNote.current });
        pendingNote.current = null;
      }
    };
  }, [ck._key, onSaveField]);

  const current = photo && photo.id === ck.assetId ? photo : null;

  return (
    <div className="detail">
      <figure className="photo">
        {current?.url ? (
          <img src={current.url} alt={`Ảnh check-in tại ${unit.name}`} />
        ) : (
          <div>
            <Icon name="image" />
            <span>{current?.failed ? 'Không tải được ảnh' : ck.assetId ? 'Đang tải ảnh…' : 'Ảnh mẫu, chưa có ảnh thật'}</span>
          </div>
        )}
      </figure>

      <dl className="dl">
        <dt>Ngày chụp</dt>
        <dd>{ck.takenAt ? fmtDate(ck.takenAt) : 'Không rõ'}</dd>
        <dt>Check-in lúc</dt>
        <dd>{fmtDate(ck.checkedAt)}</dd>
        <dt>Xác minh</dt>
        <dd><span className={`tag ${GPS_TAG[ck.gps][1]}`}>{GPS_TAG[ck.gps][0]}</span></dd>
      </dl>

      <h2>Đánh giá</h2>
      {liveMode ? (
        <Stars value={ck.rating ?? 0} onSet={(v) => void onSaveField(ck._key, { rating: v })} />
      ) : (
        <p className="hint">{ck.rating ? `${ck.rating}/5 sao` : 'Chưa đánh giá'}</p>
      )}

      <div className="note-head">
        <h2>Ghi chú</h2>
        {liveMode && saveState === 'saving' && <span className="hint">Đang lưu…</span>}
        {liveMode && saveState === 'saved' && <span className="note-status">Đã lưu</span>}
      </div>
      {liveMode ? (
        <textarea
          className="note"
          aria-label="Ghi chú chuyến đi"
          placeholder="Thêm ghi chú về chuyến đi…"
          value={note}
          onChange={(e) => {
            const val = e.target.value;
            setNote(val);
            pendingNote.current = val;
            setSaveState('saving');
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              pendingNote.current = null;
              saveTimer.current = null;
              void onSaveField(ck._key, { note: val });
              setSaveState('saved');
            }, 400);
          }}
          onBlur={flushNote}
        />
      ) : (
        <p className="note-ro hint">{ck.note || 'Chưa có ghi chú.'}</p>
      )}

      {liveMode && (
        <div className="row">
          <input
            ref={replaceInputRef}
            type="file"
            accept="image/*"
            className="sr"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onPickFile(unit.id, f, true);
            }}
          />
          <button type="button" className="btn sm" onClick={() => replaceInputRef.current?.click()}>
            <Icon name="refresh" /> Đổi ảnh
          </button>
          {ck.assetId && (
            <button type="button" className="btn sm" onClick={() => onDownloadPhoto(ck, unit.id)}>
              <Icon name="download" /> Tải ảnh
            </button>
          )}
        </div>
      )}

      {liveMode && !confirmDel && (
        <div className="row">
          <button type="button" className="btn danger" onClick={() => onRequestDelete(ck._key)}>
            <Icon name="trash" /> Xóa check-in
          </button>
        </div>
      )}
      {liveMode && confirmDel && (
        <div className="alert" role="alert">
          <span>Xóa check-in tại {unit.name}? Ảnh sẽ bị xóa và không thể khôi phục.</span>
          <div className="row">
            <button type="button" className="btn sm danger" onClick={() => onRemoveCheckin(ck._key)}>Xóa thật</button>
            <button type="button" className="btn sm" onClick={onCancelDelete}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DropView({
  unit,
  mergedParts,
  onPickFile,
  guestOrDemo,
  isDemo,
}: {
  unit: Province | DistUnit | Island;
  mergedParts?: string[];
  onPickFile: (unitId: string, file: File, replace: boolean) => void;
  guestOrDemo: boolean;
  isDemo: boolean;
}) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (f?: File | null) => {
    if (guestOrDemo || !f) return;
    onPickFile(unit.id, f, false);
  };

  return (
    <div className="detail">
      {mergedParts && mergedParts.length > 1 && <p className="hint">Check-in tại đây chỉ tính ở chế độ 34 tỉnh.</p>}
      <div
        className={`drop${over ? ' over' : ''}${guestOrDemo ? ' off' : ''}`}
        role="button"
        tabIndex={guestOrDemo ? -1 : 0}
        aria-disabled={guestOrDemo}
        aria-label={guestOrDemo ? 'Không thể tải ảnh khi đang xem mẫu' : `Kéo thả hoặc chọn ảnh để mở khóa ${unit.name}`}
        onClick={() => { if (!guestOrDemo) inputRef.current?.click(); }}
        onKeyDown={(e) => {
          if (guestOrDemo) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          if (guestOrDemo) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (guestOrDemo) return;
          e.preventDefault();
          setOver(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr"
          tabIndex={-1}
          disabled={guestOrDemo}
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Icon name="upload" />
        <strong>{guestOrDemo ? (isDemo ? 'Đang xem dữ liệu mẫu' : 'Chưa kết nối tài khoản') : `Tải ảnh tại ${unit.name}`}</strong>
        <span>
          {guestOrDemo
            ? (isDemo ? 'Tắt chế độ “Dữ liệu mẫu” ở thanh trên để check-in thật.' : 'Chưa lưu được check-in lúc này.')
            : 'Kéo thả ảnh vào đây hoặc nhấn để chọn (JPG, PNG, WebP, HEIC)'}
        </span>
      </div>
    </div>
  );
}

function Stars({ value, onSet }: { value: number; onSet: (v: number) => void }) {
  return (
    <div className="stars" role="group" aria-label="Đánh giá chuyến đi">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={`star${value >= n ? ' on' : ''}`} aria-pressed={value >= n} aria-label={`${n} sao`} onClick={() => onSet(value === n ? 0 : n)}>
          <Icon name="star" />
        </button>
      ))}
    </div>
  );
}
