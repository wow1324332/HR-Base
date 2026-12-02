// src/components/CustomDatePicker.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Calendar, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export default function CustomDatePicker({
  value, // 'YYYY-MM-DD'
  onChange,
  placeholder = '날짜 선택',
  minDate = '', // 종료일 선택 시 시작일 이전 날짜 비활성화용
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const parseInitYearMonth = (val) => {
    if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m] = val.split('-').map(Number);
      return { year: y, month: m };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  };

  const [viewDate, setViewDate] = useState(() => parseInitYearMonth(value));

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleOpenToggle = () => {
    if (!isOpen) {
      setViewDate(parseInitYearMonth(value || minDate));
    }
    setIsOpen((prev) => !prev);
  };

  const moveMonth = (delta) => {
    setViewDate((prev) => {
      let nextM = prev.month + delta;
      let nextY = prev.year;
      if (nextM < 1) {
        nextM = 12;
        nextY -= 1;
      } else if (nextM > 12) {
        nextM = 1;
        nextY += 1;
      }
      return { year: nextY, month: nextM };
    });
  };

  // 해당 월의 날짜 배열 계산
  const firstDayOfWeek = new Date(viewDate.year, viewDate.month - 1, 1).getDay();
  const daysInMonth = new Date(viewDate.year, viewDate.month, 0).getDate();

  const todayObj = new Date();
  const todayStr = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(todayObj.getDate()).padStart(2, '0')}`;

  const formatDisplay = (ymd) => {
    if (!ymd) return placeholder;
    const [y, m, d] = ymd.split('-');
    return `${y}. ${m}. ${d}`;
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={handleOpenToggle}
        className={`w-full px-3 py-2 text-xs bg-white border rounded-xl flex items-center justify-between transition cursor-pointer shadow-2xs ${
          isOpen
            ? 'border-blue-600 ring-2 ring-blue-600/20'
            : 'border-slate-300 hover:border-blue-400'
        }`}
      >
        <span
          className={`inline-flex items-center gap-2 ${
            value ? 'font-extrabold text-[#0B1E3B]' : 'font-semibold text-slate-400'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>{formatDisplay(value)}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute left-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-40">
          {/* 연월 이동 상단 바 */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => moveMonth(-1)}
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-extrabold text-[#0B1E3B]">
              {viewDate.year}년 {viewDate.month}월
            </span>
            <button
              type="button"
              onClick={() => moveMonth(1)}
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 요일 헤더 */}
          <div className="grid grid-cols-7 text-center mb-1">
            {WEEKDAYS.map((w, idx) => (
              <span
                key={w}
                className={`text-[10px] font-extrabold py-1 ${
                  idx === 0 ? 'text-rose-500' : idx === 6 ? 'text-blue-600' : 'text-slate-400'
                }`}
              >
                {w}
              </span>
            ))}
          </div>

          {/* 일자 그리드 */}
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`empty_${i}`} />
            ))}

            {Array.from({ length: daysInMonth }, (_, idx) => {
              const day = idx + 1;
              const ymd = `${viewDate.year}-${String(viewDate.month).padStart(
                2,
                '0'
              )}-${String(day).padStart(2, '0')}`;
              const isSelected = value === ymd;
              const isToday = todayStr === ymd;
              const isDisabled = Boolean(minDate && ymd < minDate);

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    onChange(ymd);
                    setIsOpen(false);
                  }}
                  className={`h-7 rounded-lg text-xs transition ${
                    isDisabled
                      ? 'text-slate-300 cursor-not-allowed'
                      : isSelected
                      ? 'bg-blue-600 text-white font-extrabold shadow-xs cursor-pointer'
                      : isToday
                      ? 'bg-blue-50 text-blue-700 font-extrabold hover:bg-blue-100 cursor-pointer'
                      : 'text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
