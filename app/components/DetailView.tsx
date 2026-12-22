'use client';

// Province / district / island detail view. Renders the back button + tags, then one of three bodies depending on
// state: the pending upload form (a photo was just selected), a saved check-in (checkedView) or the drop-to-checkin
// prompt (dropView). Ported from the prototype's renderDetail()/pendingForm()/checkedView()/dropView() block.
// Only the gps *label* is ever written — coordinates are read client-side then discarded, so this component
// never sees them.

import React, { useEffect, useState } from 'react';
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
  onSaveField: (key: string, patch: Partial<CheckInRecord>) => void;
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

  return (
    <div className="detail">
      <button type="button" className="back" onClick={onClose}>
        <Icon name="back" /> Quay lại
      </button>

      <div className="dh">
        <h3>{unit.name}</h3>
        <div className="tags">
          {!isIsland && !isDist && (unit as Province).region && (
            <span className="tag" style={{ '--c': `var(${REG[(unit as Province).region].c})` } as React.CSSProperties}>
              {(unit as Province).region}
            </span>
          )}
          {!isIsland && !isDist && (unit as Province).city && <span className="tag">Thành phố trực thuộc trung ương</span>}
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

      {isDist && (unit as DistUnit).p && (
        <div className="row">
          <button type="button" className="btn sm" onClick={() => onShowProvince((unit as DistUnit).p!)}>Xem tỉnh {(unit as DistUnit).pname ?? (unit as DistUnit).p}</button>
        </div>
      )}
      {!isDist && !isIsland && state.map === '63' && (
        <div className="row">
          <button type="button" className="btn sm" onClick={() => onShowDistricts(unit.id)}>Xem các huyện</button>
        </div>
      )}

      {state.err && (
        <div className="alert" role="alert">
          {state.err}
          <button type="button" style={{ marginLeft: 8 }} onClick={onClearErr}>&times;</button>
        </div>
      )}

      {pending && pending.id === unit.id ? (
        <PendingForm unit={unit} P={pending} needConsent={needConsent} onSubmit={onSubmit} onCancel={onCancelPending} />
      ) : effective ? (
        <CheckedView
          unit={unit}
          ck={effective}
          confirmDel={confirmDel}
          assets={assets}
          onSaveField={onSaveField}
          onRequestDelete={onRequestDelete}
          onCancelDelete={onCancelDelete}
          onRemoveCheckin={onRemoveCheckin}
          onDownloadPhoto={onDownloadPhoto}
          liveMode={state.mode === 'live' && !state.demo}
        />
      ) : (
        <DropView unit={unit} mergedParts={mergedParts} onPickFile={onPickFile} guestOrDemo={state.mode !== 'live' || state.demo} />
      )}
    </div>
  );
}

function PendingForm({ unit, P, needConsent, onSubmit, onCancel }: { unit: Province | DistUnit | Island; P: PendingFile; needConsent: boolean; onSubmit: (p: PendingFile) => void; onCancel: () => void }) {
  const [rating, setRating] = useState(P.rating);
  const [note, setNote] = useState(P.note);
  const [agree, setAgree] = useState(P.agree);
  const [doc, setDoc] = useState<DocKind | null>(null);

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

      <textarea
        className="note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú ngắn về chuyến đi (không bắt buộc)"
      />

      {needConsent && (
        <label className="agree">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            Tôi đã đọc{' '}
            <button type="button" onClick={() => setDoc('privacy')}>Chính sách quyền riêng tư</button>{' '}
            và{' '}
            <button type="button" onClick={() => setDoc('terms')}>Điều khoản sử dụng</button>, và xác nhận tôi có quyền tải ảnh này lên.
          </span>
        </label>
      )}

      <div className="row">
        <button type="button" className="btn primary" disabled={P.busy || (needConsent && !agree)} onClick={() => onSubmit({ ...P, rating, note, agree })}>
          <Icon name="check" /> {P.busy ? 'Đang lưu…' : P.replace ? 'Lưu ảnh mới' : `Mở khóa ${unit.name}`}
        </button>
        <button type="button" className="btn" onClick={onCancel}>Huỷ</button>
      </div>

      {doc && <DocOverlay kind={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

function CheckedView({ unit, ck, confirmDel, assets, onSaveField, onRequestDelete, onCancelDelete, onRemoveCheckin, onDownloadPhoto, liveMode }: { unit: Province | DistUnit | Island; ck: EffectiveRecord; confirmDel: boolean; assets: AssetsApi | null; onSaveField: (key: string, patch: Partial<CheckInRecord>) => void; onRequestDelete: (key: string) => void; onCancelDelete: () => void; onRemoveCheckin: (key: string) => void; onDownloadPhoto: (ck: CheckInRecord, unitId: string) => void; liveMode: boolean }) {
  const [note, setNote] = useState(ck.note ?? '');
  // Keyed by asset id so switching check-ins resets the load state without a
  // synchronous setState in the effect.
  const [photo, setPhoto] = useState<{ id: string; url: string | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!ck.assetId || !assets) return;
    let cancelled = false;
    assets.open(ck.assetId).then((url) => { if (!cancelled) setPhoto({ id: ck.assetId!, url, failed: false }); }).catch(() => { if (!cancelled) setPhoto({ id: ck.assetId!, url: null, failed: true }); });
    return () => { cancelled = true; };
  }, [ck.assetId, assets]);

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
        <Stars value={ck.rating ?? 0} onSet={(v) => onSaveField(ck._key, { rating: v })} />
      ) : (
        <p className="hint">{ck.rating ? `${ck.rating}/5 sao` : 'Chưa đánh giá'}</p>
      )}

      {liveMode && ck.note !== undefined && (
        <textarea
          className="note"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            onSaveField(ck._key, { note: e.target.value });
          }}
        />
      )}

      {liveMode && ck.assetId && (
        <div className="row">
          <button type="button" className="btn sm" onClick={() => onDownloadPhoto(ck, unit.id)}>
            <Icon name="download" /> Tải ảnh
          </button>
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
          Xóa check-in tại {unit.name}? Ảnh sẽ bị xóa và không thể khôi phục.
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="btn sm danger" onClick={() => onRemoveCheckin(ck._key)}>Xóa thật</button>
            <button type="button" className="btn sm" onClick={onCancelDelete}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DropView({ unit, mergedParts, onPickFile, guestOrDemo }: { unit: Province | DistUnit | Island; mergedParts?: string[]; onPickFile: (unitId: string, file: File, replace: boolean) => void; guestOrDemo: boolean }) {
  return (
    <div className="detail">
      <p className="hint">{guestOrDemo ? 'Đăng nhập để check-in.' : `Kéo thả hoặc chọn ảnh bạn chụp tại ${unit.name}.`}</p>
      {mergedParts && mergedParts.length > 1 && <p className="hint">Check-in tại đây chỉ tính ở chế độ 34 tỉnh.</p>}
      <button type="button" className="btn primary" onClick={() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) onPickFile(unit.id, f, false); }; inp.click(); }}>
        <Icon name="camera" /> Tải ảnh check-in để mở khóa
      </button>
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
