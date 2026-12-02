// src/components/ScheduleBoard.jsx
import React, { useState, useMemo } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Megaphone,
  FileText,
  X,
  Pencil,
  Trash2,
  ArrowRight,
  Building2,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import CustomDatePicker from './CustomDatePicker';
import { db } from '../firebaseConfig';
import { ROLES, BRANCH_LIST } from '../constants';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_VISIBLE_LANES = 4; // 한 주에 동시에 보여줄 최대 막대 줄 수 (초과분은 +N 더보기로 표시)

const COLOR_THEMES = {
  blue: {
    label: '일반 업무',
    bar: 'bg-blue-600 hover:bg-blue-700 text-white',
    dot: 'bg-blue-600',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  emerald: {
    label: '행사 · 휴무',
    bar: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    dot: 'bg-emerald-600',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  violet: {
    label: '회의 · 점검',
    bar: 'bg-violet-600 hover:bg-violet-700 text-white',
    dot: 'bg-violet-600',
    badge: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  rose: {
    label: '중요 마감',
    bar: 'bg-rose-600 hover:bg-rose-700 text-white',
    dot: 'bg-rose-600',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  navy: {
    label: '기타 일정',
    bar: 'bg-[#0B1E3B] hover:bg-slate-800 text-white',
    dot: 'bg-[#0B1E3B]',
    badge: 'bg-slate-200 text-[#0B1E3B] border-slate-300',
  },
};

const toYmd = (y, m, d) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const getTodayYmd = () => {
  const now = new Date();
  return toYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
};

export default function ScheduleBoard({
  user,
  schedules = [],
  notices = [],
  scopedRequests = [],
  onNavigate,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const todayYmd = getTodayYmd();

  // 현재 보고 있는 연/월 상태
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  // 상단 카테고리 필터 ('ALL' | 'CUSTOM' | 'NOTICE' | 'REQUEST') & 완료 문서 표시 토글
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showCompletedReqs, setShowCompletedReqs] = useState(false);
  const [branchFilter, setBranchFilter] = useState('ALL');

  // 일자 클릭 시 해당 날짜 전체 일정 브리핑 모달 ('YYYY-MM-DD' | null)
  const [selectedDayYmd, setSelectedDayYmd] = useState(null);

  // 개별 막대(띠) 클릭 시 상세 열람 모달
  const [activeEvent, setActiveEvent] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 직접 일정 등록 / 수정 폼 모달 상태
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    startDate: todayYmd,
    endDate: todayYmd,
    color: 'blue',
    targetBranch: isMaster ? 'ALL' : user.branch,
    memo: '',
  });

  // 월 이동 핸들러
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

  const goToday = () => {
    const now = new Date();
    setViewDate({ year: now.getFullYear(), month: now.getMonth() + 1 });
  };

  // ============================================================================
  // 1. 3개 소스(직접 일정 + 스케줄 공지 + 문서 희망 처리일) 통합 정규화
  // ============================================================================
  const unifiedEvents = useMemo(() => {
    const list = [];

    // (A) 스케줄러 직접 등록 일정 (hr_schedules)
    schedules.forEach((s) => {
      if (!s.startDate || !s.endDate) return;
      // 권한 필터: MEMBER는 전사 공통('ALL') 또는 본인 사업장 일정만 표시
      if (
        !isMaster &&
        s.targetBranch &&
        s.targetBranch !== 'ALL' &&
        s.targetBranch !== user.branch
      ) {
        return;
      }
      // MASTER 사업장 필터 적용 시
      if (
        isMaster &&
        branchFilter !== 'ALL' &&
        s.targetBranch !== 'ALL' &&
        s.targetBranch !== branchFilter
      ) {
        return;
      }

      const start = s.startDate;
      const end = s.endDate >= s.startDate ? s.endDate : s.startDate;
      const theme = COLOR_THEMES[s.color] || COLOR_THEMES.blue;

      list.push({
        uid: `custom_${s.id}`,
        rawId: s.id,
        source: 'CUSTOM',
        priority: 2,
        title: s.title,
        startDate: start,
        endDate: end,
        branchLabel: s.targetBranch === 'ALL' ? '전사' : s.targetBranch,
        barClass: theme.bar,
        colorKey: s.color || 'blue',
        raw: s,
      });
    });

    // (B) 공지사항 중 '스케줄 공지' 연동 (hr_notices)
    notices.forEach((n) => {
      if (!n.isSchedule || !n.scheduleStart || !n.scheduleEnd) return;
      const start = n.scheduleStart;
      const end = n.scheduleEnd >= n.scheduleStart ? n.scheduleEnd : n.scheduleStart;

      list.push({
        uid: `notice_${n.id}`,
        rawId: n.id,
        source: 'NOTICE',
        priority: 1, // 공지 스케줄이 최상단 줄에 먼저 배치되도록 우선순위 부여
        title: n.title,
        startDate: start,
        endDate: end,
        branchLabel: '공지',
        barClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
        raw: n,
      });
    });

    // (C) 문서 접수 희망 처리일 연동 (hr_requests)
    scopedRequests.forEach((r) => {
      if (!r.desiredDate || r.isDiscarded || r.status === 'REJECTED') return;
      if (r.status === 'COMPLETED' && !showCompletedReqs) return;
      if (isMaster && branchFilter !== 'ALL' && r.branch !== branchFilter) return;

      let barClass =
        'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300';
      let statusPrefix = '희망';

      if (r.status === 'COMPLETED') {
        barClass = 'bg-slate-200 hover:bg-slate-300 text-slate-500 line-through';
        statusPrefix = '완료';
      } else if (r.desiredDate < todayYmd) {
        barClass = 'bg-rose-600 hover:bg-rose-700 text-white';
        statusPrefix = '지연';
      } else if (r.desiredDate === todayYmd) {
        barClass = 'bg-amber-500 hover:bg-amber-600 text-white';
        statusPrefix = '오늘마감';
      }

      list.push({
        uid: `req_${r.id}`,
        rawId: r.id,
        source: 'REQUEST',
        priority: 3,
        title: `[${statusPrefix}] ${r.targetName} · ${r.docType.replace(' 신청서', '')}`,
        startDate: r.desiredDate,
        endDate: r.desiredDate,
        branchLabel: r.branch,
        barClass,
        raw: r,
      });
    });

    // 상단 카테고리 탭 필터링
    return list.filter((ev) =>
      categoryFilter === 'ALL' ? true : ev.source === categoryFilter
    );
  }, [
    schedules,
    notices,
    scopedRequests,
    isMaster,
    user.branch,
    categoryFilter,
    showCompletedReqs,
    branchFilter,
    todayYmd,
  ]);

  // ============================================================================
  // 2. 달력 주간(Week) 그리드 생성 & 연속 '띠(Multi-day Bar)' 레인 배치 계산
  // ============================================================================
  const calendarWeeks = useMemo(() => {
    const { year, month } = viewDate;
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthLastDate = new Date(year, month - 1, 0).getDate();

    const cells = [];

    // 이전 달 꼬리 날짜 채우기
    const prevY = month === 1 ? year - 1 : year;
    const prevM = month === 1 ? 12 : month - 1;
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthLastDate - i;
      cells.push({
        ymd: toYmd(prevY, prevM, d),
        dayNum: d,
        isCurrentMonth: false,
      });
    }

    // 이번 달 날짜 채우기
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        ymd: toYmd(year, month, d),
        dayNum: d,
        isCurrentMonth: true,
      });
    }

    // 다음 달 앞부분 날짜 채우기 (7의 배수 맞춤)
    const nextY = month === 12 ? year + 1 : year;
    const nextM = month === 12 ? 1 : month + 1;
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      cells.push({
        ymd: toYmd(nextY, nextM, nextDay++),
        dayNum: nextDay - 1,
        isCurrentMonth: false,
      });
    }

    // 7일 단위로 주(Week) 분할 후 각 주에 걸치는 막대(Bar) 레인 배정
    const weeks = [];
    for (let w = 0; w < cells.length; w += 7) {
      const weekDays = cells.slice(w, w + 7).map((c, idx) => ({
        ...c,
        dayOfWeek: idx,
        isToday: c.ymd === todayYmd,
      }));

      const weekStart = weekDays[0].ymd;
      const weekEnd = weekDays[6].ymd;

      // 이번 주와 하루라도 겹치는 모든 이벤트 추출 및 정렬 (시작 빠른 순 -> 기간 긴 순 -> 우선순위 순)
      const overlapping = unifiedEvents
        .filter((ev) => ev.endDate >= weekStart && ev.startDate <= weekEnd)
        .sort((a, b) => {
          if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
          if (a.endDate !== b.endDate) return b.endDate.localeCompare(a.endDate);
          return a.priority - b.priority;
        });

      const lanes = []; // lanes[laneIdx] = [occupied booleans for 0..6]
      const placedBars = [];
      const hiddenCountByCol = [0, 0, 0, 0, 0, 0, 0];

      overlapping.forEach((ev) => {
        const clampedStart = ev.startDate < weekStart ? weekStart : ev.startDate;
        const clampedEnd = ev.endDate > weekEnd ? weekEnd : ev.endDate;

        const colStart = weekDays.findIndex((d) => d.ymd === clampedStart);
        const colEnd = weekDays.findIndex((d) => d.ymd === clampedEnd);
        if (colStart === -1 || colEnd === -1) return;

        // 비어 있는 가장 위쪽 레인(줄) 탐색
        let assignedLane = -1;
        for (let l = 0; l < lanes.length; l++) {
          let canFit = true;
          for (let c = colStart; c <= colEnd; c++) {
            if (lanes[l][c]) {
              canFit = false;
              break;
            }
          }
          if (canFit) {
            assignedLane = l;
            break;
          }
        }

        if (assignedLane === -1) {
          assignedLane = lanes.length;
          lanes.push([false, false, false, false, false, false, false]);
        }

        for (let c = colStart; c <= colEnd; c++) {
          lanes[assignedLane][c] = true;
        }

        if (assignedLane < MAX_VISIBLE_LANES) {
          placedBars.push({
            ...ev,
            lane: assignedLane,
            colStart,
            colEnd,
            continuesPrev: ev.startDate < weekStart,
            continuesNext: ev.endDate > weekEnd,
          });
        } else {
          for (let c = colStart; c <= colEnd; c++) {
            hiddenCountByCol[c] += 1;
          }
        }
      });

      weeks.push({
        weekKey: weekStart,
        days: weekDays,
        bars: placedBars,
        hiddenCountByCol,
      });
    }

    return weeks;
  }, [viewDate, unifiedEvents, todayYmd]);

  // 특정 날짜(YYYY-MM-DD)에 걸친 전체 일정 목록 조회
  const getEventsForDate = (ymd) =>
    unifiedEvents
      .filter((ev) => ev.startDate <= ymd && ev.endDate >= ymd)
      .sort((a, b) => a.priority - b.priority);

  // 직접 등록한 일정의 수정·삭제 권한 여부
  const canManageCustom = (rawSchedule) => {
    if (!rawSchedule) return false;
    if (isMaster) return true;
    return (
      rawSchedule.authorUid === user.uid ||
      (rawSchedule.targetBranch === user.branch && rawSchedule.authorRole !== ROLES.MASTER)
    );
  };

  // ============================================================================
  // 3. 일정 등록 / 수정 / 삭제 핸들러
  // ============================================================================
  const openCreateModal = (defaultYmd = todayYmd) => {
    setEditingSchedule(null);
    setForm({
      title: '',
      startDate: defaultYmd,
      endDate: defaultYmd,
      color: 'blue',
      targetBranch: isMaster ? 'ALL' : user.branch,
      memo: '',
    });
    setSelectedDayYmd(null);
    setActiveEvent(null);
    setIsFormOpen(true);
  };

  const openEditModal = (rawSchedule) => {
    setEditingSchedule(rawSchedule);
    setForm({
      title: rawSchedule.title || '',
      startDate: rawSchedule.startDate || todayYmd,
      endDate: rawSchedule.endDate || rawSchedule.startDate || todayYmd,
      color: rawSchedule.color || 'blue',
      targetBranch: rawSchedule.targetBranch || (isMaster ? 'ALL' : user.branch),
      memo: rawSchedule.memo || '',
    });
    setActiveEvent(null);
    setConfirmDelete(false);
    setIsFormOpen(true);
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle || !form.startDate || !form.endDate) return;

    const finalEnd = form.endDate < form.startDate ? form.startDate : form.endDate;
    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        startDate: form.startDate,
        endDate: finalEnd,
        color: form.color,
        targetBranch: isMaster ? form.targetBranch : user.branch,
        memo: form.memo.trim(),
      };

      if (editingSchedule) {
        await updateDoc(doc(db, 'hr_schedules', editingSchedule.id), {
          ...payload,
          updatedAtClient: Date.now(),
        });
      } else {
        await addDoc(collection(db, 'hr_schedules'), {
          ...payload,
          authorUid: user.uid,
          authorName: user.name,
          authorBranch: user.branch,
          authorRole: user.role,
          createdAt: serverTimestamp(),
          createdAtClient: Date.now(),
        });
      }
      setIsFormOpen(false);
      setEditingSchedule(null);
    } catch (err) {
      console.error('스케줄 저장 오류:', err);
      alert('일정 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async () => {
    if (!activeEvent || activeEvent.source !== 'CUSTOM') return;
    try {
      await deleteDoc(doc(db, 'hr_schedules', activeEvent.rawId));
      setActiveEvent(null);
      setConfirmDelete(false);
    } catch (err) {
      console.error('스케줄 삭제 오류:', err);
    }
  };

  // 날짜 셀 클릭 시: 일정이 있으면 일자 브리핑 모달 오픈, 비어 있으면 즉시 해당 날짜로 새 일정 작성 오픈
  const handleDayCellClick = (ymd) => {
    const dayEvents = getEventsForDate(ymd);
    if (dayEvents.length > 0) {
      setSelectedDayYmd(ymd);
    } else {
      openCreateModal(ymd);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* 상단 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-blue-50/90 via-blue-50/50 to-indigo-50/70 border-b border-blue-100 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* 좌측: 연월 네비게이션 */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center bg-white border border-blue-200/90 rounded-xl p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => moveMonth(-1)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0B1E3B] transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-sm font-extrabold text-[#0B1E3B] tracking-tight min-w-[105px] text-center">
                {viewDate.year}년 {viewDate.month}월
              </span>
              <button
                type="button"
                onClick={() => moveMonth(1)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#0B1E3B] transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={goToday}
              className="px-3 py-2 rounded-xl bg-white border border-blue-200/80 hover:bg-blue-50 text-xs font-extrabold text-blue-700 shadow-2xs transition cursor-pointer"
            >
              오늘
            </button>
          </div>

          {/* 우측: 완료 문서 포함 토글 & 일정 등록 버튼 */}
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/90 border border-blue-200/70 text-[11px] font-bold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCompletedReqs}
                onChange={(e) => setShowCompletedReqs(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>완료 문서 표시</span>
            </label>

            <button
              type="button"
              onClick={() => openCreateModal(todayYmd)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>일정 등록</span>
            </button>
          </div>
        </div>

        {/* 필터 바 & 컬러 범례 */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          {/* 종류별 필터 탭 */}
          <div className="flex flex-wrap bg-blue-950/10 p-1 rounded-xl text-xs font-bold gap-1">
            {[
              { id: 'ALL', label: '전체 보기' },
              { id: 'CUSTOM', label: '일반 일정' },
              { id: 'NOTICE', label: '스케줄 공지' },
              { id: 'REQUEST', label: '문서 희망기한' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-white text-[#0B1E3B] shadow-2xs font-extrabold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* MASTER 전용: 사업장 필터 */}
          {isMaster ? (
            <div className="flex flex-wrap items-center gap-1">
              {['ALL', ...BRANCH_LIST].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBranchFilter(b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    branchFilter === b
                      ? 'bg-[#0B1E3B] text-white'
                      : 'bg-white/70 text-slate-600 hover:bg-white'
                  }`}
                >
                  {b === 'ALL' ? '전 사업장' : b}
                </button>
              ))}
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-3 text-[11px] font-bold text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" /> 스케줄 공지
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" /> 일반 일정
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" /> 문서 희망기한
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 캘린더 요일 헤더 */}
      <div className="grid grid-cols-7 bg-[#0B1E3B] text-white border-b border-slate-200 select-none">
        {WEEKDAYS.map((w, idx) => (
          <div
            key={w}
            className={`py-2.5 text-center text-xs font-extrabold ${
              idx === 0
                ? 'text-rose-300'
                : idx === 6
                ? 'text-blue-300'
                : 'text-blue-50'
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* 주간(Week) 단위 연속 '띠(Multi-day Bar)' 캘린더 바디 */}
      <div className="divide-y divide-slate-200">
        {calendarWeeks.map((week) => (
          <div key={week.weekKey} className="relative min-h-[112px]">
            {/* [레이어 1] 7개 일자 배경 셀 (클릭 시 일자 브리핑 / 새 일정 등록) */}
            <div className="absolute inset-0 grid grid-cols-7 divide-x divide-slate-200/80">
              {week.days.map((day) => (
                <div
                  key={day.ymd}
                  onClick={() => handleDayCellClick(day.ymd)}
                  className={`group relative transition cursor-pointer ${
                    !day.isCurrentMonth
                      ? 'bg-slate-50/75 hover:bg-slate-100/80'
                      : day.isToday
                      ? 'bg-blue-50/45 hover:bg-blue-50/80'
                      : 'bg-white hover:bg-slate-50/90'
                  }`}
                >
                  {/* 셀 우측 상단 호버 시 빠른 '+' 추가 버튼 */}
                  <button
                    type="button"
                    title={`${day.ymd} 일정 추가`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openCreateModal(day.ymd);
                    }}
                    className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 w-5 h-5 rounded-md bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white flex items-center justify-center transition cursor-pointer z-20"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {/* [레이어 2] 상단 일자 숫자 + 연속 가로 '띠(Bar)' 그리드 */}
            <div className="relative z-10 pointer-events-none flex flex-col pb-2">
              {/* 일자 숫자 행 */}
              <div className="grid grid-cols-7">
                {week.days.map((day) => (
                  <div key={day.ymd} className="px-2 pt-1.5 pb-1 flex items-center">
                    <span
                      className={`inline-flex items-center justify-center text-xs font-extrabold ${
                        day.isToday
                          ? 'w-6 h-6 rounded-full bg-blue-600 text-white shadow-2xs'
                          : !day.isCurrentMonth
                          ? 'text-slate-300'
                          : day.dayOfWeek === 0
                          ? 'text-rose-600'
                          : day.dayOfWeek === 6
                          ? 'text-blue-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {day.dayNum}
                    </span>
                  </div>
                ))}
              </div>

              {/* 연속 막대('띠') 렌더링 그리드 */}
              {week.bars.length > 0 && (
                <div className="grid grid-cols-7 gap-y-1 mt-0.5">
                  {week.bars.map((bar) => (
                    <div
                      key={`${week.weekKey}_${bar.uid}`}
                      style={{
                        gridColumn: `${bar.colStart + 1} / ${bar.colEnd + 2}`,
                        gridRow: bar.lane + 1,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDelete(false);
                        setActiveEvent(bar);
                      }}
                      title={`${bar.title} (${bar.startDate} ~ ${bar.endDate})`}
                      className={`pointer-events-auto h-[22px] px-2 flex items-center gap-1 text-[11px] font-extrabold truncate shadow-2xs transition cursor-pointer select-none ${
                        bar.barClass
                      } ${
                        bar.continuesPrev
                          ? 'ml-0 rounded-l-none pl-1.5'
                          : 'ml-1 rounded-l-md'
                      } ${
                        bar.continuesNext
                          ? 'mr-0 rounded-r-none pr-1.5'
                          : 'mr-1 rounded-r-md'
                      }`}
                    >
                      {bar.continuesPrev && (
                        <span className="text-[9px] opacity-80 shrink-0">◀</span>
                      )}
                      {bar.source === 'NOTICE' && (
                        <Megaphone className="w-3 h-3 shrink-0 opacity-90" />
                      )}
                      {bar.source === 'REQUEST' && (
                        <FileText className="w-3 h-3 shrink-0 opacity-90" />
                      )}
                      <span className="truncate">{bar.title}</span>
                      {bar.continuesNext && (
                        <span className="ml-auto text-[9px] opacity-80 shrink-0">▶</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 4줄 초과 시 하단 '+N건 더보기' 표시 */}
              {week.hiddenCountByCol.some((cnt) => cnt > 0) && (
                <div className="grid grid-cols-7 mt-1">
                  {week.hiddenCountByCol.map((cnt, colIdx) => (
                    <div key={colIdx} className="px-1.5">
                      {cnt > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayYmd(week.days[colIdx].ymd);
                          }}
                          className="pointer-events-auto w-full text-left px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-extrabold text-slate-600 cursor-pointer"
                        >
                          +{cnt}건 더보기
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* ===================================================================== */}
      {/* [모달 1] 특정 날짜 클릭 시 해당 일자 전체 일정 리스트 브리핑 모달     */}
      {/* ===================================================================== */}
      {selectedDayYmd && (
        <div
          onClick={() => setSelectedDayYmd(null)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-blue-400" />
                <h4 className="text-sm font-extrabold">
                  {selectedDayYmd.replace(/-/g, '. ')} 일정 브리핑
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayYmd(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="custom-scrollbar bg-slate-100 p-4 space-y-2.5 overflow-y-auto flex-1">
              {getEventsForDate(selectedDayYmd).map((ev) => (
                <div
                  key={ev.uid}
                  onClick={() => {
                    setSelectedDayYmd(null);
                    setConfirmDelete(false);
                    setActiveEvent(ev);
                  }}
                  className="p-3.5 rounded-xl bg-white hover:bg-blue-50/60 border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3 cursor-pointer transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${ev.barClass}`}
                      >
                        {ev.source === 'NOTICE'
                          ? '스케줄 공지'
                          : ev.source === 'REQUEST'
                          ? '문서 희망일'
                          : ev.branchLabel}
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">
                        {ev.startDate === ev.endDate
                          ? ev.startDate.slice(5).replace('-', '.')
                          : `${ev.startDate.slice(5).replace('-', '.')} ~ ${ev.endDate
                              .slice(5)
                              .replace('-', '.')}`}
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      {ev.title}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => openCreateModal(selectedDayYmd)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>이 날짜로 새 일정 추가</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedDayYmd(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* [모달 2] 막대('띠') 클릭 시 유형별 상세 보기 & 연동 메뉴 이동 모달     */}
      {/* ===================================================================== */}
      {activeEvent && (
        <div
          onClick={() => {
            setActiveEvent(null);
            setConfirmDelete(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {activeEvent.source === 'NOTICE' ? (
                  <Megaphone className="w-4 h-4 text-indigo-300" />
                ) : activeEvent.source === 'REQUEST' ? (
                  <FileText className="w-4 h-4 text-amber-300" />
                ) : (
                  <CalendarDays className="w-4 h-4 text-blue-400" />
                )}
                <h4 className="text-sm font-extrabold">
                  {activeEvent.source === 'NOTICE'
                    ? '스케줄 공지 상세'
                    : activeEvent.source === 'REQUEST'
                    ? '문서 희망 처리일 정보'
                    : '등록 일정 상세'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveEvent(null);
                  setConfirmDelete(false);
                }}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 p-5 space-y-3.5 text-xs">
              <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${activeEvent.barClass}`}>
                    {activeEvent.branchLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[11px]">
                    <Clock className="w-3 h-3 text-blue-600" />
                    {activeEvent.startDate === activeEvent.endDate
                      ? activeEvent.startDate
                      : `${activeEvent.startDate} ~ ${activeEvent.endDate}`}
                  </span>
                </div>

                <h3 className="text-sm font-extrabold text-[#0B1E3B] leading-snug pt-0.5">
                  {activeEvent.title}
                </h3>

                {/* 유형별 상세 내용 */}
                {activeEvent.source === 'CUSTOM' && (
                  <>
                    {activeEvent.raw.memo ? (
                      <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-wrap leading-relaxed">
                        {activeEvent.raw.memo}
                      </p>
                    ) : (
                      <p className="text-slate-400">등록된 상세 메모가 없습니다.</p>
                    )}
                    <p className="text-[11px] text-slate-400 font-semibold pt-1">
                      등록자: {activeEvent.raw.authorName} ({activeEvent.raw.authorBranch})
                    </p>
                  </>
                )}

                {activeEvent.source === 'NOTICE' && (
                  <p className="text-xs text-slate-700 bg-indigo-50/50 p-3 rounded-lg border border-indigo-100 whitespace-pre-wrap max-h-44 overflow-y-auto custom-scrollbar leading-relaxed">
                    {activeEvent.raw.content}
                  </p>
                )}

                {activeEvent.source === 'REQUEST' && (
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1 text-slate-700">
                    <p>
                      · 신청 사업장: <strong className="text-slate-900">{activeEvent.raw.branch}</strong>
                    </p>
                    <p>
                      · 대상 임직원: <strong className="text-slate-900">{activeEvent.raw.targetName}</strong> ({activeEvent.raw.department || '-'})
                    </p>
                    <p>
                      · 서류 종류: <strong className="text-slate-900">{activeEvent.raw.docType}</strong>
                    </p>
                    <p className="flex items-center gap-1 pt-0.5">
                      · 현재 상태:{' '}
                      {activeEvent.raw.status === 'COMPLETED' ? (
                        <span className="inline-flex items-center gap-1 font-extrabold text-blue-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> 발급 완료됨
                        </span>
                      ) : activeEvent.raw.desiredDate < todayYmd ? (
                        <span className="inline-flex items-center gap-1 font-extrabold text-rose-600">
                          <AlertTriangle className="w-3.5 h-3.5" /> 기한 지연 (미처리)
                        </span>
                      ) : (
                        <span className="font-extrabold text-amber-700">접수 · 발급 대기중</span>
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* 하단 액션 바 */}
            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between">
              {activeEvent.source === 'CUSTOM' && canManageCustom(activeEvent.raw) ? (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteSchedule}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      삭제 확정
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-600 cursor-pointer"
                    >
                      취소
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(activeEvent.raw)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-extrabold cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-blue-300" />
                      <span>수정</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-rose-50 hover:text-rose-600 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>삭제</span>
                    </button>
                  </div>
                )
              ) : activeEvent.source === 'NOTICE' ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveEvent(null);
                    onNavigate('notices');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  <span>공지사항 보드로 이동</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : activeEvent.source === 'REQUEST' ? (
                <button
                  type="button"
                  onClick={() => {
                    const targetMenu =
                      activeEvent.raw.status === 'COMPLETED' ? 'req-history' : 'req-active';
                    setActiveEvent(null);
                    onNavigate(targetMenu);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  <span>
                    {activeEvent.raw.status === 'COMPLETED'
                      ? '발급 내역 보드로 이동'
                      : '문서 접수 · 발급하러 가기'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => {
                  setActiveEvent(null);
                  setConfirmDelete(false);
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* [모달 3] 스케줄러 직접 일정 등록 / 수정 모달                          */}
      {/* ===================================================================== */}
      {isFormOpen && (
        <div
          onClick={() => setIsFormOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-blue-400" />
                {editingSchedule ? '스케줄 수정' : '새 스케줄 등록'}
              </h4>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveSchedule}
              className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto"
            >
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3.5">
                {/* 일정 제목 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    일정 · 업무명 *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    placeholder="예: 4분기 정기 인사평가 취합 기간"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                {/* 시작일 ~ 종료일 (포털 CustomDatePicker 연동) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      시작일 *
                    </label>
                    <CustomDatePicker
                      value={form.startDate}
                      onChange={(ymd) =>
                        setForm((prev) => ({
                          ...prev,
                          startDate: ymd,
                          endDate: prev.endDate < ymd ? ymd : prev.endDate,
                        }))
                      }
                      placeholder="시작일 선택"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                      종료일 *
                    </label>
                    <CustomDatePicker
                      value={form.endDate}
                      minDate={form.startDate}
                      onChange={(ymd) => setForm((prev) => ({ ...prev, endDate: ymd }))}
                      placeholder="종료일 선택"
                    />
                  </div>
                </div>

                {/* 띠(막대) 색상 테마 선택 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                    캘린더 띠 색상 구분
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(COLOR_THEMES).map(([key, item]) => {
                      const selected = form.color === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setForm({ ...form, color: key })}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            selected
                              ? 'bg-white border-blue-600 text-[#0B1E3B] ring-2 ring-blue-600/20 shadow-2xs'
                              : 'bg-white/70 border-slate-300 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${item.dot}`} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* MASTER 전용: 공유 범위(전사 또는 특정 사업장) 선택 */}
                {isMaster && (
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                      일정 공유 대상 사업장
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {['ALL', ...BRANCH_LIST].map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setForm({ ...form, targetBranch: b })}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                            form.targetBranch === b
                              ? 'bg-[#0B1E3B] border-[#0B1E3B] text-white'
                              : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Building2 className="w-3 h-3" />
                          <span>{b === 'ALL' ? '전 사업장 공통' : b}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 상세 메모 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    상세 메모 (선택)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="일정 관련 참고사항이나 담당 업무 메모를 입력해 주세요."
                    value={form.memo}
                    onChange={(e) => setForm({ ...form, memo: e.target.value })}
                    className="custom-scrollbar w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-medium placeholder:text-slate-400 focus:outline-none focus:border-blue-600 resize-none"
                  />
                </div>
              </div>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? '저장 중...' : editingSchedule ? '수정 완료' : '일정 등록하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
