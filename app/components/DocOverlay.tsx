'use client';

// Privacy policy + terms overlay, ported from the prototype's DOCS/FILL/rich block.
// The texts are DRAFTS with {{op}}/{{mail}}/{{days}} placeholders (see spec §6) —
// they gate consent but must be filled and legally reviewed before shipping.

import React, { useEffect, useMemo, useRef } from 'react';

export type DocKind = 'privacy' | 'terms';

interface DocSection {
  h: string;
  paras: string[];
}

const DOCS: Record<DocKind, { title: string; sections: DocSection[] }> = {
  privacy: {
    title: 'Chính sách quyền riêng tư',
    sections: [
      {
        h: 'Ảnh và dữ liệu của bạn',
        paras: [
          'Tripmap chỉ lưu ảnh bạn tải lên cùng một số thông tin bạn nhập: ngày check-in, số sao và ghi chú. Ảnh chỉ mình bạn xem được.',
          'Chúng tôi đọc GPS trong ảnh chỉ để kiểm tra xem ảnh có chụp trong khu vực đã chọn hay không. Tọa độ không bao giờ được lưu lại — chỉ trạng thái khớp/lệch được ghi nhận.',
        ],
      },
      {
        h: 'Lưu trữ',
        paras: [
          'Ảnh và check-in được lưu trên máy chủ của {{op}}. Bạn có thể tải toàn bộ dữ liệu của mình về hoặc xóa toàn bộ bất cứ lúc nào từ mục Tiến độ.',
          'Dữ liệu được xóa trong vòng {{days}} ngày sau khi bạn xóa.',
        ],
      },
      {
        h: 'Liên hệ',
        paras: ['Nếu có thắc mắc về dữ liệu của bạn, hãy liên hệ {{mail}}.'],
      },
    ],
  },
  terms: {
    title: 'Điều khoản sử dụng',
    sections: [
      {
        h: 'Quyền tải ảnh',
        paras: [
          'Khi tải ảnh lên, bạn xác nhận mình có quyền sử dụng ảnh đó và ảnh được chụp tại khu vực bạn check-in. {{op}} có thể gỡ ảnh vi phạm điều khoản này.',
        ],
      },
      {
        h: 'Sử dụng dịch vụ',
        paras: [
          'Tripmap được cung cấp “nguyên trạng”. Bạn chịu trách nhiệm về nội dung ghi chú và ảnh bạn đăng.',
        ],
      },
      {
        h: 'Liên hệ',
        paras: ['Liên hệ {{mail}} nếu có tranh chấp về việc sử dụng ảnh.'],
      },
    ],
  },
};

/** Highlight {{placeholder}} tokens with the .fill class, splitting text into spans. */
function rich(text: string): React.ReactNode[] {
  return text.split(/(\{\{[^}]+\}\})/g).map((part, i) =>
    part.startsWith('{{') ? <span key={i} className="fill">{part}</span> : <React.Fragment key={i}>{part}</React.Fragment>,
  );
}

export default function DocOverlay({ kind, onClose }: { kind: DocKind; onClose: () => void }) {
  const doc = useMemo(() => DOCS[kind], [kind]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && sheetRef.current) {
        const focusable = sheetRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prev?.focus();
    };
  }, [onClose]);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={doc.title} onClick={onClose}>
      <div className="sheet" ref={sheetRef} onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>{doc.title}</h3>
          <button ref={closeBtnRef} type="button" className="btn sm" onClick={onClose}>Đóng</button>
        </header>
        <div className="body">
          <p className="hint">Bản nháp — cần điền thông tin nhà vận hành và rà soát pháp lý trước khi phát hành.</p>
          {doc.sections.map((s) => (
            <section key={s.h}>
              <h4>{s.h}</h4>
              {s.paras.map((p) => <p key={p.slice(0, 24)}>{rich(p)}</p>)}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
