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
  ChevronDown,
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
  Globe,
  Lock,
  Users,
  Check,
} from 'lucide-react';
import CustomDatePicker from './CustomDatePicker';
import { db } from '../firebaseConfig';
import { ROLES, BRANCH_LIST } from '../constants';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_VISIBLE_LANES = 4;

// 알록달록한 색상을 배제하고 블루·네이비 계열의 명도/채도 차이로만 구분하는 톤온톤 팔레트
const COLOR_THEMES = {
  deepNavy: {
    label: '핵심 · 중요 일정',
    bar: 'bg-[#0B1E3B] hover:bg-[#132C52] text-white',
    dot: 'bg-[#0B1E3B]',
  },
  royalBlue: {
    label: '일반 업무',
    bar: 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white',
    dot: 'bg-[#1D4ED8]',
  },
  clearBlue: {
    label: '일정 · 협업',
    bar: 'bg-[#3B82F6] hover:bg-[#2563EB] text-white',
    dot: 'bg-[#3B82F6]',
  },
  softSky: {
    label: '회의 · 안내',
    bar: 'bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#0B1E3B] border border-[#93C5FD]',
    dot: 'bg-[#60A5FA]',
  },
  iceSlate: {
    label: '참고 · 기타',
    bar: 'bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#1E3A8A] border border-[#CBD5E1]',
    dot: 'bg-[#94A3B8]',
  },
};

// 구버전 색상 키 호환 매핑
const resolveTheme = (colorKey) => {
  if (COLOR_THEMES[colorKey]) return COLOR_THEMES[colorKey];
  if (colorKey === 'navy' || colorKey === 'rose') return COLOR_THEMES.deepNavy;
  if (colorKey === 'blue') return COLOR_THEMES.royalBlue;
  if (colorKey === 'emerald') return COLOR_THEMES.clearBlue;
  if (colorKey === 'violet') return COLOR_THEMES.softSky;
  return COLOR_THEMES.royalBlue;
};

// 회원 고유 식별키 추출 헬퍼 (uid 또는 id 또는 사번 기준 통일)
const getMemberKey = (u) => String(u?.uid || u?.id || u?.empNo || '');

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
  memberUsers = [],
  onNavigate,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const myUserKey = getMemberKey(user);
  const todayYmd = getTodayYmd();

  // 승인 완료된 회원 목록 (회원 관리 기준 · PENDING/REJECTED 제외)
  const approvedMembers = useMemo(
    () =>
      (memberUsers || []).filter(
        (m) => !m.status || m.status === 'APPROVED'
      ),
    [memberUsers]
  );

  // 사업장별 멤버 그룹핑
  const membersByBranch = useMemo(() => {
    const grouped = {};
    BRANCH_LIST.forEach((b) => {
      grouped[b] = [];
    });
    approvedMembers.forEach((m) => {
      const b = m.branch || '기타';
      if (!grouped[b]) grouped[b] = [];
      grouped[b].push(m);
    });
    return grouped;
  }, [approvedMembers]);

  // 현재 보고 있는 연/월 상태
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  // 상단 필터 상태
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [showCompletedReqs, setShowCompletedReqs] = useState(false);
  const [branchFilter, setBranchFilter] = useState('ALL');

  // 모달 상태
  const [selectedDayYmd, setSelectedDayYmd] = useState(null);
  const [activeEvent, setActiveEvent] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 일정 등록 / 수정 모달 & 시네마틱 아코디언 상태
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [expandedBranch, setExpandedBranch] = useState(null);
  const [formNotice, setFormNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    startDate: todayYmd,
    endDate: todayYmd,
    color: 'royalBlue',
    shareScope: 'ALL', // 'ALL' (전체공개) | 'SELECTED' (특정 멤버 지정 공개)
    sharedMemberKeys: [],
    memo: '',
  });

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

  // 현재 접속자가 해당 스케줄을 볼 수 있는지 엄격 판별
  const canViewSchedule = (s) => {
    if (isMaster) return true;
    // 작성자 본인은 항상 열람 가능
    if (
      (s.authorUid && s.authorUid === user.uid) ||
      (s.authorKey && s.authorKey === myUserKey)
    ) {
      return true;
    }

    const scope = s.shareScope || 'ALL';
    if (scope === 'ALL') {
      // 구버전 targetBranch 데이터 호환
      if (s.targetBranch && s.targetBranch !== 'ALL' && s.targetBranch !== user.branch) {
        return false;
      }
      return true;
    }

    // 'SELECTED': 지정된 멤버 명단에 포함된 사람만 표시 (미포함 멤버는 아예 안 보임)
    const allowedKeys = Array.isArray(s.sharedMemberKeys) ? s.sharedMemberKeys : [];
    const candidates = [myUserKey, user.uid, user.empNo].filter(Boolean).map(String);
    return candidates.some((k) => allowedKeys.includes(k));
  };

  // ============================================================================
  // 1. 3개 소스(직접 일정 + 스케줄 공지 + 문서 희망 처리일) 통합 & 블루 톤온톤 매핑
  // ============================================================================
  const unifiedEvents = useMemo(() => {
    const list = [];

    // (A) 스케줄러 직접 등록 일정 (hr_schedules)
    schedules.forEach((s) => {
      if (!s.startDate || !s.endDate) return;
      if (!canViewSchedule(s)) return;

      // MASTER 상단 사업장 필터 동작
      if (isMaster && branchFilter !== 'ALL') {
        const scope = s.shareScope || 'ALL';
        if (scope === 'SELECTED') {
          const allowed = Array.isArray(s.sharedMemberKeys) ? s.sharedMemberKeys : [];
          const hasBranchMember = (membersByBranch[branchFilter] || []).some((m) =>
            allowed.includes(getMemberKey(m))
          );
          if (!hasBranchMember && s.authorBranch !== branchFilter) return;
        } else if (s.targetBranch && s.targetBranch !== 'ALL' && s.targetBranch !== branchFilter) {
          return;
        }
      }

      const start = s.startDate;
      const end = s.endDate >= s.startDate ? s.endDate : s.startDate;
      const theme = resolveTheme(s.color);
      const isPrivate = s.shareScope === 'SELECTED';
      const memberCnt = Array.isArray(s.sharedMemberKeys) ? s.sharedMemberKeys.length : 0;

      list.push({
        uid: `custom_${s.id}`,
        rawId: s.id,
        source: 'CUSTOM',
        priority: 2,
        title: s.title,
        startDate: start,
        endDate: end,
        isPrivate,
        branchLabel: isPrivate ? `지정공개 ${memberCnt}명` : '전체공개',
        barClass: theme.bar,
        raw: s,
      });
    });

    // (B) 스케줄 공지 연동 (딥 슬레이트 블루 톤)
    notices.forEach((n) => {
      if (!n.isSchedule || !n.scheduleStart || !n.scheduleEnd) return;
      const start = n.scheduleStart;
      const end = n.scheduleEnd >= n.scheduleStart ? n.scheduleEnd : n.scheduleStart;

      list.push({
        uid: `notice_${n.id}`,
        rawId: n.id,
        source: 'NOTICE',
        priority: 1,
        title: n.title,
        startDate: start,
        endDate: end,
        branchLabel: '스케줄 공지',
        barClass: 'bg-[#1E3A8A] hover:bg-[#172554] text-white',
        raw: n,
      });
    });

    // (C) 문서 접수 희망 처리일 연동 (블루 명도/테두리 위계로 통일)
    scopedRequests.forEach((r) => {
      if (!r.desiredDate || r.isDiscarded || r.status === 'REJECTED') return;
      if (r.status === 'COMPLETED' && !showCompletedReqs) return;
      if (isMaster && branchFilter !== 'ALL' && r.branch !== branchFilter) return;

      let barClass =
        'bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1E40AF] border border-[#BFDBFE]';
      let statusPrefix = '희망';

      if (r.status === 'COMPLETED') {
        barClass = 'bg-slate-100 hover:bg-slate-200 text-slate-400 border border-slate-200 line-through';
        statusPrefix = '완료';
      } else if (r.desiredDate < todayYmd) {
        // 지연 건: 가장 진한 미드나잇 네이비 + 밝은 스카이 포인트 보더로 강하게 식별
        barClass = 'bg-[#071429] hover:bg-[#0B1E3B] text-sky-200 ring-1 ring-blue-400/50';
        statusPrefix = '지연';
      } else if (r.desiredDate === todayYmd) {
        // 오늘 마감: 선명한 포커스 블루
        barClass = 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white';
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

    return list.filter((ev) =>
      categoryFilter === 'ALL' ? true : ev.source === categoryFilter
    );
  }, [
    schedules,
    notices,
    scopedRequests,
    isMaster,
    user.branch,
    user.uid,
    user.empNo,
    myUserKey,
    categoryFilter,
    showCompletedReqs,
    branchFilter,
    membersByBranch,
    todayYmd,
  ]);

  // ============================================================================
  // 2. 달력 주간 그리드 & 연속 '띠(Multi-day Bar)' 레인 배치 계산
  // ============================================================================
  const calendarWeeks = useMemo(() => {
    const { year, month } = viewDate;
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthLastDate = new Date(year, month - 1, 0).getDate();

    const cells = [];

    const prevY = month === 1 ? year - 1 : year;
    const prevM = month === 1 ? 12 : month - 1;
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthLastDate - i;
      cells.push({ ymd: toYmd(prevY, prevM, d), dayNum: d, isCurrentMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ ymd: toYmd(year, month, d), dayNum: d, isCurrentMonth: true });
    }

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

    const weeks = [];
    for (let w = 0; w < cells.length; w += 7) {
      const weekDays = cells.slice(w, w + 7).map((c, idx) => ({
        ...c,
        dayOfWeek: idx,
        isToday: c.ymd === todayYmd,
      }));

      const weekStart = weekDays[0].ymd;
      const weekEnd = weekDays[6].ymd;

      const overlapping = unifiedEvents
        .filter((ev) => ev.endDate >= weekStart && ev.startDate <= weekEnd)
        .sort((a, b) => {
          if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
          if (a.endDate !== b.endDate) return b.endDate.localeCompare(a.endDate);
          return a.priority - b.priority;
        });

      const lanes = [];
      const placedBars = [];
      const hiddenCountByCol = [0, 0, 0, 0, 0, 0, 0];

      overlapping.forEach((ev) => {
        const clampedStart = ev.startDate < weekStart ? weekStart : ev.startDate;
        const clampedEnd = ev.endDate > weekEnd ? weekEnd : ev.endDate;

        const colStart = weekDays.findIndex((d) => d.ymd === clampedStart);
        const colEnd = weekDays.findIndex((d) => d.ymd === clampedEnd);
        if (colStart === -1 || colEnd === -1) return;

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

  const getEventsForDate = (ymd) =>
    unifiedEvents
      .filter((ev) => ev.startDate <= ymd && ev.endDate >= ymd)
      .sort((a, b) => a.priority - b.priority);

  const canManageCustom = (rawSchedule) => {
    if (!rawSchedule) return false;
    if (isMaster) return true;
    return (
      rawSchedule.authorUid === user.uid ||
      rawSchedule.authorKey === myUserKey
    );
  };

  // ============================================================================
  // 3. 멤버 공유 토글 헬퍼 & 일정 등록 / 수정 / 삭제 핸들러
  // ============================================================================
  const toggleSingleMember = (memberKey) => {
    setFormNotice('');
    setForm((prev) => {
      const exists = prev.sharedMemberKeys.includes(memberKey);
      const nextKeys = exists
        ? prev.sharedMemberKeys.filter((k) => k !== memberKey)
        : [...prev.sharedMemberKeys, memberKey];
      return { ...prev, sharedMemberKeys: nextKeys };
    });
  };

  const toggleWholeBranch = (branchName) => {
    setFormNotice('');
    const branchMembers = membersByBranch[branchName] || [];
    const branchKeys = branchMembers.map(getMemberKey).filter(Boolean);
    if (branchKeys.length === 0) return;

    setForm((prev) => {
      const allSelected = branchKeys.every((k) =>
        prev.sharedMemberKeys.includes(k)
      );
      const nextKeys = allSelected
        ? prev.sharedMemberKeys.filter((k) => !branchKeys.includes(k))
        : Array.from(new Set([...prev.sharedMemberKeys, ...branchKeys]));
      return { ...prev, sharedMemberKeys: nextKeys };
    });
  };

  const openCreateModal = (defaultYmd = todayYmd) => {
    setEditingSchedule(null);
    setFormNotice('');
    setExpandedBranch(null);
    setForm({
      title: '',
      startDate: defaultYmd,
      endDate: defaultYmd,
      color: 'royalBlue',
      shareScope: 'ALL',
      sharedMemberKeys: !isMaster && myUserKey ? [myUserKey] : [],
      memo: '',
    });
    setSelectedDayYmd(null);
    setActiveEvent(null);
    setIsFormOpen(true);
  };

  const openEditModal = (rawSchedule) => {
    setEditingSchedule(rawSchedule);
    setFormNotice('');
    setExpandedBranch(null);
    setForm({
      title: rawSchedule.title || '',
      startDate: rawSchedule.startDate || todayYmd,
      endDate: rawSchedule.endDate || rawSchedule.startDate || todayYmd,
      color: COLOR_THEMES[rawSchedule.color] ? rawSchedule.color : 'royalBlue',
      shareScope: rawSchedule.shareScope || 'ALL',
      sharedMemberKeys: Array.isArray(rawSchedule.sharedMemberKeys)
        ? rawSchedule.sharedMemberKeys
        : [],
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

    // 특정 멤버 지정 공개 선택 시 최소 1명 체크 검증 (단, 일반 멤버 본인은 자동 포함)
    let finalSharedKeys = Array.from(new Set(form.sharedMemberKeys));
    if (form.shareScope === 'SELECTED') {
      if (!isMaster && myUserKey && !finalSharedKeys.includes(myUserKey)) {
        finalSharedKeys.push(myUserKey);
      }
      if (finalSharedKeys.length === 0) {
        setFormNotice('공개할 멤버를 최소 1명 이상 선택하거나 [전체 공개]로 변경해 주세요.');
        return;
      }
    }

    // 상세 모달 표기용 공유 멤버 이름 스냅샷
    const sharedMemberSummary =
      form.shareScope === 'SELECTED'
        ? approvedMembers
            .filter((m) => finalSharedKeys.includes(getMemberKey(m)))
            .map((m) => `${m.name}(${m.branch})`)
        : [];

    const finalEnd = form.endDate < form.startDate ? form.startDate : form.endDate;
    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        startDate: form.startDate,
        endDate: finalEnd,
        color: form.color,
        shareScope: form.shareScope,
        sharedMemberKeys: form.shareScope === 'SELECTED' ? finalSharedKeys : [],
        sharedMemberSummary,
        targetBranch: 'ALL',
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
          authorKey: myUserKey,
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
      setFormNotice('일정 저장 중 오류가 발생했습니다.');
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

  const handleDayCellClick = (ymd) => {
    const dayEvents = getEventsForDate(ymd);
    if (dayEvents.length > 0) {
      setSelectedDayYmd(ymd);
    } else {
      openCreateModal(ymd);
    }
  };

  // 사업장 키 배열 (기본 BRANCH_LIST + 기타 존재 시 포함)
  const branchKeys = useMemo(() => {
    const extra = Object.keys(membersByBranch).filter(
      (k) => !BRANCH_LIST.includes(k) && membersByBranch[k].length > 0
    );
    return [...BRANCH_LIST, ...extra];
  }, [membersByBranch]);

  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* 좌측: 연월 이동 */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center bg-white rounded-xl p-1 shadow-sm">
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
              className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 hover:bg-white/20 text-xs font-extrabold text-white transition cursor-pointer"
            >
              오늘
            </button>
          </div>

          {/* 우측: 완료 문서 표시 & 일정 등록 */}
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-blue-100 cursor-pointer select-none transition">
              <input
                type="checkbox"
                checked={showCompletedReqs}
                onChange={(e) => setShowCompletedReqs(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-blue-300 text-blue-500 focus:ring-blue-400"
              />
              <span>완료 문서 표시</span>
            </label>

            <button
              type="button"
              onClick={() => openCreateModal(todayYmd)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>일정 등록</span>
            </button>
          </div>
        </div>

        {/* 필터 탭 & 블루 톤온톤 범례 */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
          <div className="flex flex-wrap bg-[#071429]/80 border border-white/10 p-1 rounded-xl text-xs font-bold gap-1">
            {[
              { id: 'ALL', label: '전체 보기' },
              { id: 'CUSTOM', label: '등록 일정' },
              { id: 'NOTICE', label: '스케줄 공지' },
              { id: 'REQUEST', label: '문서 희망기한' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-white text-[#0B1E3B] shadow-xs font-extrabold'
                    : 'text-blue-200/80 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isMaster ? (
            <div className="flex flex-wrap items-center gap-1">
              {['ALL', ...BRANCH_LIST].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBranchFilter(b)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    branchFilter === b
                      ? 'bg-sky-400 text-[#0B1E3B] font-extrabold'
                      : 'bg-white/10 text-blue-100/80 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  {b === 'ALL' ? '전 사업장' : b}
                </button>
              ))}
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-3 text-[11px] font-bold text-blue-100">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B1E3B] border border-sky-300/60" /> 핵심 · 공지
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#3B82F6]" /> 일반 업무
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DBEAFE] border border-[#93C5FD]" /> 안내 · 희망기한
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 캘린더 베젤 영역 (외곽 매트와 순백색 셀의 색대비 확보) */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 캘린더 요일 헤더 */}
          <div className="grid grid-cols-7 bg-[#132C52] text-white border-b border-slate-400/80 divide-x divide-white/10 select-none">
            {WEEKDAYS.map((w, idx) => (
              <div
                key={w}
                className={`py-2.5 text-center text-xs font-extrabold ${
                  idx === 0
                    ? 'text-sky-300'
                    : idx === 6
                    ? 'text-blue-300'
                    : 'text-white'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          {/* 주간(Week) 연속 띠 캘린더 바디 */}
          <div className="divide-y divide-slate-300">
            {calendarWeeks.map((week) => (
              <div key={week.weekKey} className="relative min-h-[116px]">
                {/* 배경 셀 레이어 (타월 음영 · 주말 틴트 · 오늘 하이라이트 명확화) */}
                <div className="absolute inset-0 grid grid-cols-7 divide-x divide-slate-300">
                  {week.days.map((day) => (
                    <div
                      key={day.ymd}
                      onClick={() => handleDayCellClick(day.ymd)}
                      className={`group relative transition cursor-pointer ${
                        !day.isCurrentMonth
                          ? 'bg-slate-200/80 hover:bg-slate-200'
                          : day.isToday
                          ? 'bg-blue-100/60 hover:bg-blue-100/90 ring-2 ring-inset ring-blue-600/45'
                          : day.dayOfWeek === 0 || day.dayOfWeek === 6
                          ? 'bg-slate-50/90 hover:bg-blue-50/50'
                          : 'bg-white hover:bg-blue-50/40'
                      }`}
                    >
                      <button
                        type="button"
                        title={`${day.ymd} 일정 추가`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openCreateModal(day.ymd);
                        }}
                        className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 w-5 h-5 rounded-md bg-blue-100 hover:bg-[#0B1E3B] text-[#0B1E3B] hover:text-white flex items-center justify-center transition cursor-pointer z-20 shadow-2xs"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* 상단 날짜 숫자 + 가로 연속 막대(띠) 레이어 */}
                <div className="relative z-10 pointer-events-none flex flex-col pb-2">
                  <div className="grid grid-cols-7">
                    {week.days.map((day) => (
                      <div key={day.ymd} className="px-2.5 pt-1.5 pb-1 flex items-center">
                        <span
                          className={`inline-flex items-center justify-center text-xs font-extrabold ${
                            day.isToday
                              ? 'w-6 h-6 rounded-full bg-[#1D4ED8] text-white shadow-xs'
                              : !day.isCurrentMonth
                              ? 'text-slate-400 font-semibold'
                              : day.dayOfWeek === 0 || day.dayOfWeek === 6
                              ? 'text-[#1E40AF]'
                              : 'text-slate-900'
                          }`}
                        >
                          {day.dayNum}
                        </span>
                      </div>
                    ))}
                  </div>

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
                          className={`pointer-events-auto h-[22px] px-2 flex items-center gap-1 text-[11px] font-extrabold truncate shadow-xs transition cursor-pointer select-none ${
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
                            <span className="text-[9px] opacity-75 shrink-0">◀</span>
                          )}
                          {bar.source === 'NOTICE' && (
                            <Megaphone className="w-3 h-3 shrink-0 opacity-90" />
                          )}
                          {bar.source === 'REQUEST' && (
                            <FileText className="w-3 h-3 shrink-0 opacity-90" />
                          )}
                          {bar.source === 'CUSTOM' && bar.isPrivate && (
                            <Lock className="w-2.5 h-2.5 shrink-0 opacity-85" />
                          )}
                          <span className="truncate">{bar.title}</span>
                          {bar.continuesNext && (
                            <span className="ml-auto text-[9px] opacity-75 shrink-0">▶</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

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
                              className="pointer-events-auto w-full text-left px-1.5 py-0.5 rounded bg-blue-100/80 hover:bg-blue-200 text-[10px] font-extrabold text-[#0B1E3B] cursor-pointer"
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
        </div>
      </div>

      {/* ===================================================================== */}
      {/* [모달 1] 일자별 브리핑 모달                                            */}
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
                        {ev.branchLabel}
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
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
      {/* [모달 2] 막대('띠') 상세 보기 모달                                     */}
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
                  <Megaphone className="w-4 h-4 text-blue-300" />
                ) : activeEvent.source === 'REQUEST' ? (
                  <FileText className="w-4 h-4 text-sky-300" />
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
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold ${activeEvent.barClass}`}>
                    {activeEvent.isPrivate && <Lock className="w-2.5 h-2.5" />}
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

                {activeEvent.source === 'CUSTOM' && (
                  <>
                    {activeEvent.raw.memo ? (
                      <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-200 whitespace-pre-wrap leading-relaxed">
                        {activeEvent.raw.memo}
                      </p>
                    ) : (
                      <p className="text-slate-400">등록된 상세 메모가 없습니다.</p>
                    )}

                    {/* 지정 공개된 멤버 목록 표시 */}
                    {activeEvent.raw.shareScope === 'SELECTED' &&
                      Array.isArray(activeEvent.raw.sharedMemberSummary) &&
                      activeEvent.raw.sharedMemberSummary.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <span className="text-[11px] font-extrabold text-[#0B1E3B] flex items-center gap-1">
                            <Users className="w-3 h-3 text-blue-600" />
                            열람 허용 멤버
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {activeEvent.raw.sharedMemberSummary.map((label, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-800"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    <p className="text-[11px] text-slate-400 font-semibold pt-1">
                      등록자: {activeEvent.raw.authorName} ({activeEvent.raw.authorBranch})
                    </p>
                  </>
                )}

                {activeEvent.source === 'NOTICE' && (
                  <p className="text-xs text-slate-700 bg-blue-50/50 p-3 rounded-lg border border-blue-100 whitespace-pre-wrap max-h-44 overflow-y-auto custom-scrollbar leading-relaxed">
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
                        <span className="inline-flex items-center gap-1 font-extrabold text-[#0B1E3B]">
                          <AlertTriangle className="w-3.5 h-3.5 text-blue-600" /> 기한 지연 (미처리)
                        </span>
                      ) : (
                        <span className="font-extrabold text-blue-700">접수 · 발급 대기중</span>
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between">
              {activeEvent.source === 'CUSTOM' && canManageCustom(activeEvent.raw) ? (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteSchedule}
                      className="px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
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
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#0B1E3B] text-white text-xs font-extrabold cursor-pointer"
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
      {/* [모달 3] 스케줄 등록 / 수정 (시네마틱 멤버 공유 셀렉터 + 블루 톤온톤) */}
      {/* ===================================================================== */}
      {isFormOpen && (
        <div
          onClick={() => setIsFormOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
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
              {formNotice && (
                <div className="p-3 rounded-xl bg-[#0B1E3B] text-blue-100 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>{formNotice}</span>
                </div>
              )}

              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3.5">
                {/* 1. 일정명 */}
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

                {/* 2. 시작일 ~ 종료일 */}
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

                {/* 3. 블루 톤온톤 배지 농도 선택 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1.5">
                    배지 블루 톤 구분 (명도 · 채도 단계)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(COLOR_THEMES).map(([key, item]) => {
                      const selected = form.color === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setForm({ ...form, color: key })}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            selected
                              ? 'bg-white border-blue-600 text-[#0B1E3B] ring-2 ring-blue-600/20 shadow-2xs'
                              : 'bg-white/70 border-slate-300 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <span className={`w-3 h-3 rounded-full border border-blue-900/15 ${item.dot}`} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. 공개 범위 설정 (전체 공개 vs 사업장별 멤버 시네마틱 선택) */}
                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-extrabold text-slate-700">
                      공개 대상 설정 (비공유 멤버에게는 일정이 보이지 않습니다)
                    </label>
                    {form.shareScope === 'SELECTED' && (
                      <span className="text-[11px] font-extrabold text-blue-700">
                        선택됨 {form.sharedMemberKeys.length}명
                      </span>
                    )}
                  </div>

                  {/* 전체 공개 / 멤버 지정 토글 탭 */}
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-300/70">
                    <button
                      type="button"
                      onClick={() => {
                        setFormNotice('');
                        setForm({ ...form, shareScope: 'ALL' });
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        form.shareScope === 'ALL'
                          ? 'bg-[#0B1E3B] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>전사 전체 공개</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFormNotice('');
                        setForm({ ...form, shareScope: 'SELECTED' });
                        if (!expandedBranch && branchKeys.length > 0) {
                          setExpandedBranch(branchKeys[0]);
                        }
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        form.shareScope === 'SELECTED'
                          ? 'bg-[#1D4ED8] text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>특정 멤버 지정 공개</span>
                    </button>
                  </div>

                  {/* 시네마틱 사업장 -> 멤버 아코디언 패널 */}
                  <div
                    className={`grid transition-all duration-300 ease-out ${
                      form.shareScope === 'SELECTED'
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="pt-1 space-y-2">
                        {branchKeys.map((branchName) => {
                          const list = membersByBranch[branchName] || [];
                          const isExpanded = expandedBranch === branchName;
                          const branchMemberKeys = list.map(getMemberKey).filter(Boolean);
                          const selectedInBranch = branchMemberKeys.filter((k) =>
                            form.sharedMemberKeys.includes(k)
                          ).length;
                          const isAllBranchSelected =
                            branchMemberKeys.length > 0 &&
                            selectedInBranch === branchMemberKeys.length;

                          return (
                            <div
                              key={branchName}
                              className={`rounded-xl border transition-all duration-200 overflow-hidden ${
                                isExpanded
                                  ? 'bg-[#0B1E3B] border-[#1E3A8A] shadow-md'
                                  : 'bg-white border-slate-300 hover:border-blue-400'
                              }`}
                            >
                              {/* 사업장 헤더 바 */}
                              <div
                                onClick={() =>
                                  setExpandedBranch(isExpanded ? null : branchName)
                                }
                                className="px-3.5 py-2.5 flex items-center justify-between cursor-pointer select-none"
                              >
                                <div className="flex items-center gap-2">
                                  <Building2
                                    className={`w-4 h-4 transition-colors ${
                                      isExpanded ? 'text-sky-400' : 'text-blue-600'
                                    }`}
                                  />
                                  <span
                                    className={`text-xs font-extrabold ${
                                      isExpanded ? 'text-white' : 'text-[#0B1E3B]'
                                    }`}
                                  >
                                    {branchName}
                                  </span>
                                  <span
                                    className={`text-[11px] font-bold ${
                                      isExpanded ? 'text-blue-300/80' : 'text-slate-400'
                                    }`}
                                  >
                                    ({list.length}명)
                                  </span>
                                  {selectedInBranch > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-extrabold">
                                      {selectedInBranch}명 선택
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  {list.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleWholeBranch(branchName);
                                      }}
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                        isAllBranchSelected
                                          ? 'bg-sky-400 text-[#0B1E3B]'
                                          : isExpanded
                                          ? 'bg-white/10 hover:bg-white/20 text-blue-100'
                                          : 'bg-slate-100 hover:bg-blue-50 text-slate-600'
                                      }`}
                                    >
                                      {isAllBranchSelected ? '전체 해제' : '사업장 전체'}
                                    </button>
                                  )}
                                  <ChevronDown
                                    className={`w-4 h-4 transition-transform duration-300 ${
                                      isExpanded
                                        ? 'rotate-180 text-sky-300'
                                        : 'text-slate-400'
                                    }`}
                                  />
                                </div>
                              </div>

                              {/* 사업장 클릭 시 시네마틱하게 펼쳐지는 멤버 그리드 */}
                              <div
                                className={`grid transition-all duration-300 ease-out ${
                                  isExpanded
                                    ? 'grid-rows-[1fr] opacity-100'
                                    : 'grid-rows-[0fr] opacity-0'
                                }`}
                              >
                                <div className="overflow-hidden">
                                  <div className="px-3.5 pb-3 pt-1 border-t border-white/10">
                                    {list.length === 0 ? (
                                      <p className="text-[11px] text-blue-200/60 py-2 text-center">
                                        이 사업장에 등록된 승인 회원이 없습니다.
                                      </p>
                                    ) : (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1.5">
                                        {list.map((m) => {
                                          const mKey = getMemberKey(m);
                                          const isChecked =
                                            form.sharedMemberKeys.includes(mKey);
                                          return (
                                            <button
                                              key={mKey}
                                              type="button"
                                              onClick={() => toggleSingleMember(mKey)}
                                              className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all duration-150 cursor-pointer ${
                                                isChecked
                                                  ? 'bg-blue-600 border-sky-400 text-white shadow-sm'
                                                  : 'bg-[#071429]/80 border-blue-900/60 text-blue-100/80 hover:bg-white/10 hover:text-white'
                                              }`}
                                            >
                                              <div className="min-w-0">
                                                <p className="text-xs font-extrabold truncate">
                                                  {m.name}
                                                </p>
                                                <p
                                                  className={`text-[10px] truncate ${
                                                    isChecked
                                                      ? 'text-blue-100'
                                                      : 'text-blue-300/60'
                                                  }`}
                                                >
                                                  {m.position || m.department || m.empNo || '일반 멤버'}
                                                </p>
                                              </div>
                                              <span
                                                className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 border transition ${
                                                  isChecked
                                                    ? 'bg-white border-white text-blue-700'
                                                    : 'border-blue-400/40 bg-transparent'
                                                }`}
                                              >
                                                {isChecked && (
                                                  <Check className="w-3 h-3 stroke-[3]" />
                                                )}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 5. 상세 메모 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    상세 메모 (선택)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="일정 관련 참고사항이나 업무 메모를 입력해 주세요."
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
                  className="px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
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
