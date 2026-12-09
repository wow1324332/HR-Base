// src/components/NoticeBoard.jsx
import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  increment,
  arrayUnion,
} from 'firebase/firestore';
import {
  Megaphone,
  Plus,
  Pin,
  Search,
  MessageCircle,
  Pencil,
  Trash2,
  X,
  Send,
  Building2,
  Paperclip,
  Download,
  CalendarClock,
} from 'lucide-react';
import CustomDatePicker from './CustomDatePicker';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';
import { ROLES } from '../constants';

const NOTICE_FILE_ACCEPT =
  'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.hwp,.hwpx,.ppt,.pptx,.txt,.zip';

  export default function NoticeBoard({ user, notices = [] }) {
  const isMaster = user.role === ROLES.MASTER;
  const myKey = isMaster ? 'MASTER' : user.empNo || user.uid;

  const [searchKeyword, setSearchKeyword] = useState('');

  // 공지 상세 열람 모달 & 댓글 상태
  const [detailNotice, setDetailNotice] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // [MASTER 전용] 공지 등록/수정 모달 상태
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState(null);
  const [form, setForm] = useState({
    title: '',
    content: '',
    isPinned: false,
    isSchedule: false,
    scheduleStart: '',
    scheduleEnd: '',
  });
  const [attachedFiles, setAttachedFiles] = useState([]);
  const fileInputRef = useRef(null);
  const [savingNotice, setSavingNotice] = useState(false);
  const [deleteTargetNotice, setDeleteTargetNotice] = useState(null);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState(null);

// 1. 상위(App.jsx)에서 내려온 실시간 공지 목록과 열려 있는 상세 모달 동기화
  useEffect(() => {
    setDetailNotice((prev) => {
      if (!prev) return null;
      return notices.find((item) => item.id === prev.id) || null;
    });
  }, [notices]);

  // 공지 클릭 시 상세 모달 오픈 + 안 읽은 공지면 즉시 읽음(readBy) 기록
  const handleOpenNotice = async (notice) => {
    setDetailNotice(notice);
    const isRead = Array.isArray(notice.readBy) && notice.readBy.includes(myKey);
    if (!isRead && myKey) {
      try {
        await updateDoc(doc(db, 'hr_notices', notice.id), {
          readBy: arrayUnion(myKey),
        });
      } catch (err) {
        console.error('공지 읽음 처리 오류:', err);
      }
    }
  };

  // 2. 선택된 공지사항의 실시간 댓글 구독
  useEffect(() => {
    if (!detailNotice?.id) {
      setComments([]);
      return;
    }

    const q = query(
      collection(db, 'hr_notices', detailNotice.id, 'comments'),
      orderBy('createdAtClient', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => unsubscribe();
  }, [detailNotice?.id]);

  // [MASTER] 첨부 파일 선택 핸들러 (문서·이미지 다중 첨부 지원, 파일당 20MB 이하)
  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const oversized = files.find((f) => f.size > 20 * 1024 * 1024);
    if (oversized) {
      alert(`${oversized.name} 파일이 20MB를 초과합니다. 20MB 이하 파일로 등록해 주세요.`);
      e.target.value = '';
      return;
    }

    setAttachedFiles((prev) => [
      ...prev,
      ...files.map((file) => ({ name: file.name, rawFile: file })),
    ]);
    e.target.value = '';
  };

  // [MASTER] 새 공지 작성 모달 열기
  const openCreateModal = () => {
    setEditingNotice(null);
    setForm({
      title: '',
      content: '',
      isPinned: false,
      isSchedule: false,
      scheduleStart: '',
      scheduleEnd: '',
    });
    setAttachedFiles([]);
    setIsFormOpen(true);
  };

  // [MASTER] 기존 공지 수정 모달 열기
  const openEditModal = (target) => {
    setEditingNotice(target);
    setForm({
      title: (target.title || '').slice(0, 40),
      content: (target.content || '').slice(0, 1000),
      isPinned: Boolean(target.isPinned),
      isSchedule: Boolean(target.isSchedule),
      scheduleStart: target.scheduleStart || '',
      scheduleEnd: target.scheduleEnd || '',
    });
    setAttachedFiles(Array.isArray(target.attachments) ? target.attachments : []);
    setIsFormOpen(true);
  };

  // [MASTER] 공지사항 등록 및 수정 저장
  const handleSaveNotice = async (e) => {
    e.preventDefault();
    if (!isMaster) return;

    const trimmedTitle = form.title.trim().slice(0, 40);
    const trimmedContent = form.content.trim().slice(0, 1000);
    if (!trimmedTitle || !trimmedContent) return;

    if (form.isSchedule && (!form.scheduleStart || !form.scheduleEnd)) {
      alert('스케줄 공지의 시작일과 완료 기한(종료일)을 모두 선택해 주세요.');
      return;
    }
    if (form.isSchedule && form.scheduleEnd < form.scheduleStart) {
      alert('완료 기한(종료일)은 시작일 이후 날짜로 설정해 주세요.');
      return;
    }

    const schedulePayload = {
      isSchedule: Boolean(form.isSchedule),
      scheduleStart: form.isSchedule ? form.scheduleStart : null,
      scheduleEnd: form.isSchedule ? form.scheduleEnd : null,
    };

    setSavingNotice(true);
    try {
      // 새로 추가된 파일(rawFile)은 Storage에 업로드하고, 기존 첨부파일은 그대로 유지
      const uploadedAttachments = await Promise.all(
        attachedFiles.map(async (item) => {
          if (item.rawFile) {
            const uploaded = await uploadFileToStorage(item.rawFile, 'notice_files');
            return { name: uploaded.name || item.name, url: uploaded.url };
          }
          return item;
        })
      );

      if (editingNotice) {
        await updateDoc(doc(db, 'hr_notices', editingNotice.id), {
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: form.isPinned,
          ...schedulePayload,
          attachments: uploadedAttachments,
          updatedAtClient: Date.now(),
        });
      } else {
        await addDoc(collection(db, 'hr_notices'), {
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: form.isPinned,
          ...schedulePayload,
          attachments: uploadedAttachments,
          readBy: ['MASTER'],
          authorName: user.name,
          authorBranch: user.branch,
          commentCount: 0,
          createdAt: serverTimestamp(),
          createdAtClient: Date.now(),
        });
      }
      setIsFormOpen(false);
      setEditingNotice(null);
      setAttachedFiles([]);
    } catch (err) {
      console.error(err);
      alert('공지사항 저장 중 오류가 발생했습니다. 첨부파일 용량을 확인해 주세요.');
    } finally {
      setSavingNotice(false);
    }
  };

  // [MASTER] 공지사항 삭제 모달 열기 및 실제 삭제 실행
  const handleDeleteNotice = (target) => {
    if (!isMaster || !target) return;
    setDeleteTargetNotice(target);
  };

  const executeDeleteNotice = async () => {
    if (!isMaster || !deleteTargetNotice) return;
    try {
      await deleteDoc(doc(db, 'hr_notices', deleteTargetNotice.id));
      if (detailNotice?.id === deleteTargetNotice.id) {
        setDetailNotice(null);
      }
      setDeleteTargetNotice(null);
    } catch (err) {
      console.error(err);
    }
  };

  // [공통] 댓글 등록
  const handleAddComment = async (e) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || !detailNotice || submittingComment) return;

    setSubmittingComment(true);
    try {
      await addDoc(collection(db, 'hr_notices', detailNotice.id, 'comments'), {
        authorKey: user.empNo || user.uid,
        authorName: user.name,
        authorBranch: user.branch,
        authorRole: user.role,
        text: trimmed,
        createdAt: serverTimestamp(),
        createdAtClient: Date.now(),
      });

      await updateDoc(doc(db, 'hr_notices', detailNotice.id), {
        commentCount: increment(1),
      });

      setCommentText('');
    } catch (err) {
      console.error(err);
      alert('댓글 등록 중 오류가 발생했습니다.');
    } finally {
      setSubmittingComment(false);
    }
  };

  // 댓글 삭제 (시스템 팝업 없이 인라인 2단계 확인)
  const handleDeleteComment = async (comment) => {
    const myKey = user.empNo || user.uid;
    if (!isMaster && comment.authorKey !== myKey) return;

    try {
      await deleteDoc(
        doc(db, 'hr_notices', detailNotice.id, 'comments', comment.id)
      );
      await updateDoc(doc(db, 'hr_notices', detailNotice.id), {
        commentCount: increment(-1),
      });
      setConfirmDeleteCommentId(null);
    } catch (err) {
      console.error(err);
    }
  };

  const visibleNotices = notices.filter((n) => {
    if (!searchKeyword.trim()) return true;
    const kw = searchKeyword.trim().toLowerCase();
    return (
      n.title?.toLowerCase().includes(kw) ||
      n.content?.toLowerCase().includes(kw)
    );
  });
// 스케줄 공지 기간 및 마감 D-Day 상태 계산 헬퍼 (통합 스케줄러 연동 규격)
  const getScheduleBadgeInfo = (notice) => {
    if (!notice?.isSchedule || !notice.scheduleStart || !notice.scheduleEnd) return null;

    const now = new Date();
    const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;

    const shortRange = `${notice.scheduleStart.slice(5).replace('-', '.')} ~ ${notice.scheduleEnd
      .slice(5)
      .replace('-', '.')}`;

    if (todayYmd > notice.scheduleEnd) {
      return { rangeText: shortRange, statusLabel: '기한종료', tone: 'ended' };
    }
    if (todayYmd === notice.scheduleEnd) {
      return { rangeText: shortRange, statusLabel: '오늘마감', tone: 'urgent' };
    }

    const endMs = new Date(`${notice.scheduleEnd}T00:00:00`).getTime();
    const todayMs = new Date(`${todayYmd}T00:00:00`).getTime();
    const diffDays = Math.round((endMs - todayMs) / (1000 * 60 * 60 * 24));

    if (todayYmd < notice.scheduleStart) {
      return { rangeText: shortRange, statusLabel: '일정예정', tone: 'upcoming' };
    }
    if (diffDays <= 3) {
      return { rangeText: shortRange, statusLabel: `마감 D-${diffDays}`, tone: 'urgent' };
    }
    return { rangeText: shortRange, statusLabel: `D-${diffDays}`, tone: 'active' };
  };

  const formatDate = (ms) => {
    if (!ms) return '방금 전';
    const d = new Date(ms);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(
      d.getDate()
    ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  };

  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-white tracking-tight">
              HR 공지사항
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
              총 {visibleNotices.length}건
            </span>
          </div>
          <p className="text-xs text-blue-200/80 mt-0.5">
            본사 HR 총괄 주요 지침 및 인사 일정 공지를 확인하고 댓글로 소통합니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* 검색창 */}
          <div className="relative w-full sm:w-56">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="공지 제목 · 내용 검색"
              className="w-full pl-8 pr-3 py-2 text-xs bg-white text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal border border-white/20 rounded-xl shadow-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
            <Search className="w-3.5 h-3.5 text-blue-600 absolute left-2.5 top-2.5" />
          </div>

          {/* MASTER 전용: 공지 등록 버튼 */}
          {isMaster && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>공지 등록</span>
            </button>
          )}
        </div>
      </div>

      {/* 공지사항 베젤 및 리스트 영역 */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>공지 구분 · 제목</span>
            <span className="hidden sm:inline text-blue-200">
              등록일시 {isMaster ? '· 관리' : ''}
            </span>
          </div>

          {/* 공지사항 목록 바디 */}
          <div className="bg-slate-100/90 min-h-[360px]">
            {visibleNotices.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <Megaphone className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">
                  등록된 공지사항이 없습니다.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isMaster
                    ? '우측 상단 [공지 등록] 버튼을 눌러 전 사업장에 새 공지를 전달해 보세요.'
                    : '본사에서 공지사항을 등록하면 이곳에 실시간으로 표시됩니다.'}
                </p>
              </div>
            ) : (
              visibleNotices.map((notice) => {
                const isUnread =
                  !Array.isArray(notice.readBy) || !notice.readBy.includes(myKey);
                const sch = getScheduleBadgeInfo(notice);

                return (
                  <div
                    key={notice.id}
                    onClick={() => handleOpenNotice(notice)}
                    className={`px-4 py-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group border-b border-slate-300/90 ${
                      notice.isPinned
                        ? isUnread
                          ? 'bg-blue-50/90 hover:bg-blue-100/80'
                          : 'bg-blue-50/40 hover:bg-blue-50/80'
                        : isUnread
                        ? 'bg-white hover:bg-blue-50/50'
                        : 'bg-slate-100/80 hover:bg-slate-200/60'
                    }`}
                  >
                    {/* 좌측: 읽음 상태 배지 + 공지 구분 + 제목 */}
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isUnread ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2563EB] text-white text-[11px] font-extrabold shadow-2xs shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-200" />
                          미확인
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-200/90 text-slate-500 border border-slate-300/80 text-[11px] font-bold shrink-0">
                          읽음
                        </span>
                      )}

                      {notice.isPinned ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#0B1E3B] text-white shrink-0">
                          <Pin className="w-3 h-3 text-sky-300" /> 필독
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-white text-slate-600 border border-slate-300 shrink-0">
                          일반
                        </span>
                      )}

                      {sch && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                            sch.tone === 'ended'
                              ? 'bg-slate-200 text-slate-500 border border-slate-300'
                              : sch.tone === 'urgent'
                              ? 'bg-[#071429] text-sky-200 ring-1 ring-blue-400/50'
                              : 'bg-[#DBEAFE] text-[#0B1E3B] border border-[#93C5FD]'
                          }`}
                        >
                          <CalendarClock className="w-3 h-3" />
                          <span>
                            {sch.rangeText} ({sch.statusLabel})
                          </span>
                        </span>
                      )}

                      <span
                        className={`text-sm transition truncate ${
                          isUnread
                            ? 'font-extrabold text-[#0B1E3B] group-hover:text-blue-700'
                            : 'font-semibold text-slate-500 group-hover:text-slate-800'
                        }`}
                      >
                        {notice.title}
                      </span>

                      {notice.attachments?.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-[#1E3A8A] text-[10px] font-extrabold shrink-0">
                          <Paperclip className="w-3 h-3" />
                          {notice.attachments.length}
                        </span>
                      )}

                      {(notice.commentCount || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1D4ED8] text-white text-[10px] font-extrabold shrink-0">
                          <MessageCircle className="w-3 h-3" />
                          {notice.commentCount}
                        </span>
                      )}
                    </div>

                    {/* 우측 작성일시 & MASTER 전용 빠른 수정/삭제 */}
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[11px] text-slate-500 font-semibold mr-1.5">
                        {formatDate(notice.createdAtClient)}
                      </span>

                      {isMaster && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(notice)}
                            title="공지 수정"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#0B1E3B] border border-slate-300 hover:border-[#0B1E3B] text-slate-600 hover:text-white transition cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNotice(notice)}
                            title="공지 삭제"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* [모달 1] 공지사항 상세 열람 및 실시간 댓글 모달 (전체 회원 열람·댓글 가능) */}
      {detailNotice && (
        <div
          onClick={() => setDetailNotice(null)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* 모달 헤더 */}
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-blue-400" />
                <h4 className="text-sm font-extrabold tracking-tight">
                  공지사항 상세 보기
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setDetailNotice(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 본문 + 댓글 스크롤 영역 */}
            <div className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto flex-1">
              {/* 스케줄 공지인 경우 상단 일정 · 기한 배너 표시 */}
              {detailNotice.isSchedule && detailNotice.scheduleStart && (
                <div className="p-3.5 rounded-xl bg-[#DBEAFE]/70 border border-[#93C5FD] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                    <span className="text-xs font-extrabold text-[#0B1E3B]">
                      업무 · 일정 기간 : {detailNotice.scheduleStart} ~ {detailNotice.scheduleEnd}
                    </span>
                  </div>
                  {(() => {
                    const sch = getScheduleBadgeInfo(detailNotice);
                    if (!sch) return null;
                    return (
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                          sch.tone === 'ended'
                            ? 'bg-slate-200 text-slate-600'
                            : sch.tone === 'urgent'
                            ? 'bg-[#071429] text-sky-200 ring-1 ring-blue-400/50'
                            : 'bg-[#1D4ED8] text-white'
                        }`}
                      >
                        {sch.statusLabel}
                      </span>
                    );
                  })()}
                </div>
              )}

              {/* 공지 본문 카드 */}
              <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-sm space-y-3">
                <div className="pb-3 border-b border-slate-200 space-y-1.5">
                  <div className="flex items-start gap-2">
                    {detailNotice.isPinned && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 mt-0.5 rounded-md bg-[#0B1E3B] text-white text-[10px] font-extrabold shrink-0 whitespace-nowrap">
                        <Pin className="w-3 h-3 text-sky-300 shrink-0" /> 필독
                      </span>
                    )}
                    <h3 className="text-base font-extrabold text-slate-900 leading-snug break-words min-w-0">
                      {detailNotice.title}
                    </h3>
                  </div>
                  <div className="text-[11px] text-slate-500 font-semibold flex items-center gap-2">
                    <span>작성자: {detailNotice.authorName} (본사 HR 총괄)</span>
                    <span>·</span>
                    <span>등록일시: {formatDate(detailNotice.createdAtClient)}</span>
                  </div>
                </div>

                <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap min-h-[100px] py-1">
                  {detailNotice.content}
                </div>

                {/* 첨부 파일 다운로드 영역 */}
                {detailNotice.attachments?.length > 0 && (
                  <div className="mt-2 p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-2 overflow-hidden">
                    <p className="text-[11px] font-extrabold text-[#0B1E3B] flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      첨부파일 ({detailNotice.attachments.length})
                    </p>
                    <div className="flex flex-col gap-1.5 min-w-0">
                      {detailNotice.attachments.map((file, idx) => (
                        <a
                          key={idx}
                          href={file.url || file.dataUrl}
                          target="_blank"
                          rel="noreferrer"
                          download={file.name}
                          title={file.name}
                          className="w-full max-w-full min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 text-xs font-extrabold transition"
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{file.name}</span>
                          </div>
                          <span className="text-[10px] font-bold opacity-75 shrink-0">
                            받기
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 댓글 목록 & 입력 섹션 */}
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3">
                <p className="text-xs font-extrabold text-[#0B1E3B] flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4 text-blue-600" />
                  댓글 ({comments.length})
                </p>

                {/* 댓글 리스트 */}
                <div className="custom-scrollbar space-y-2 max-h-56 overflow-y-auto pr-1.5">
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">
                      첫 번째 확인 댓글이나 문의사항을 남겨보세요.
                    </p>
                  ) : (
                    comments.map((c) => {
                      const myKey = user.empNo || user.uid;
                      const canDelete = isMaster || c.authorKey === myKey;
                      const isCommentMaster = c.authorRole === ROLES.MASTER;

                      return (
                        <div
                          key={c.id}
                          className="bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 shadow-sm flex items-start justify-between gap-2"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                  isCommentMaster
                                    ? 'bg-[#0B1E3B] text-white'
                                    : 'bg-slate-200 text-[#0B1E3B]'
                                }`}
                              >
                                <Building2 className="w-2.5 h-2.5" />
                                {isCommentMaster ? '본사 총괄' : c.authorBranch}
                              </span>
                              <strong className="text-xs font-extrabold text-slate-900">
                                {c.authorName}
                              </strong>
                              <span className="text-[10px] text-slate-400">
                                {formatDate(c.createdAtClient)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 whitespace-pre-wrap break-words">
                              {c.text}
                            </p>
                          </div>

                          {canDelete &&
                            (confirmDeleteCommentId === c.id ? (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(c)}
                                  className="px-2 py-0.5 rounded-md bg-[#0B1E3B] hover:bg-blue-700 text-white text-[10px] font-extrabold cursor-pointer"
                                >
                                  삭제확인
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCommentId(null)}
                                  className="px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[10px] font-bold cursor-pointer"
                                >
                                  취소
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCommentId(c.id)}
                                title="댓글 삭제"
                                className="p-1 rounded-lg text-slate-400 hover:text-[#0B1E3B] hover:bg-slate-100 transition cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 댓글 입력 폼 */}
                <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="공지 확인 댓글이나 질문 사항을 입력하세요..."
                    className="flex-1 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || submittingComment}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>등록</span>
                  </button>
                </form>
              </div>
            </div>

            {/* 모달 하단 바 (MASTER는 여기서 바로 수정·삭제 가능) */}
            <div className="px-5 py-3.5 bg-slate-200/95 border-t border-slate-300/80 flex items-center justify-between shrink-0">
              {isMaster ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailNotice;
                      setDetailNotice(null);
                      openEditModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#15325E] text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-blue-300" />
                    <span>공지 수정</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNotice(detailNotice)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-rose-50 hover:text-rose-600 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>삭제</span>
                  </button>
                </div>
              ) : (
                <div />
              )}

              <button
                type="button"
                onClick={() => setDetailNotice(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* [모달 2] MASTER 전용 공지사항 등록 · 수정 모달 */}
      {isFormOpen && isMaster && (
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
                <Megaphone className="w-4 h-4 text-blue-400" />
                {editingNotice ? '공지사항 수정' : '새 공지사항 등록'}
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
              onSubmit={handleSaveNotice}
              className="custom-scrollbar bg-slate-100 p-5   space-y-4 overflow-y-auto"
            >
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3.5">
                {/* 공지 제목 (최대 40자 + 실시간 카운터) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-extrabold text-slate-700">
                      공지 제목 *
                    </label>
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        form.title.length >= 40 ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    >
                      {form.title.length} / 40자
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    placeholder="공지사항 제목을 입력하세요 (최대 40자)"
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value.slice(0, 40) })
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal shadow-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/25"
                  />
                </div>

                {/* 공지 내용 (최대 1000자 + 실시간 카운터) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-extrabold text-slate-700">
                      공지 내용 *
                    </label>
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        form.content.length >= 1000 ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    >
                      {form.content.length} / 1000자
                    </span>
                  </div>
                  <div className="bg-white border border-slate-300 rounded-xl shadow-sm overflow-hidden focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/25 transition">
                    <textarea
                      rows={6}
                      required
                      maxLength={1000}
                      placeholder="전 사업장 담당자에게 전달할 공지 내용을 작성해 주세요. (최대 1000자)"
                      value={form.content}
                      onChange={(e) =>
                        setForm({ ...form, content: e.target.value.slice(0, 1000) })
                      }
                      className="custom-scrollbar w-full px-3 py-2.5 pr-2 text-xs bg-transparent text-slate-900 font-medium placeholder:text-slate-400 focus:outline-none resize-none block"
                    />
                  </div>
                </div>

                {/* 첨부 파일 업로드 영역 */}
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    첨부 파일 (선택 · 문서/이미지 다중 첨부 가능)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={NOTICE_FILE_ACCEPT}
                    multiple
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-blue-400 hover:border-blue-600 bg-white rounded-xl p-3 text-center cursor-pointer shadow-sm transition"
                  >
                    <Paperclip className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                    <p className="text-xs font-bold text-slate-800">
                      클릭하여 양식(PDF·엑셀·한글·워드) 또는 이미지 추가
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      파일당 20MB 이하 문서 및 이미지 다중 첨부 가능
                    </p>
                  </div>

                  {attachedFiles.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {attachedFiles.map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 min-w-0 bg-white border border-slate-300 px-3 py-1.5 rounded-lg text-xs shadow-2xs"
                        >
                          <span
                            title={f.name}
                            className="font-bold text-blue-700 truncate min-w-0 flex-1"
                          >
                            {f.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttachedFiles((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isPinned}
                    onChange={(e) => setForm({ ...form, isPinned: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-400 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-xs font-extrabold text-[#0B1E3B]">
                    상단 필독 공지로 고정하기
                  </span>
                </label>

                {/* 스케줄 공지 선택 및 기간 설정 (향후 통합 스케줄러 연동) */}
                <div className="pt-2.5 border-t border-slate-300/80 space-y-3">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-indigo-600 shrink-0" />
                      <div>
                        <span className="block text-xs font-extrabold text-[#0B1E3B]">
                          스케줄 공지로 설정 (기한 · 일정 지정)
                        </span>
                        <span className="text-[10px] text-slate-500">
                          지정한 시작일~완료기한이 통합 스케줄러 캘린더에 반영됩니다
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.isSchedule}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const now = new Date();
                        const today = `${now.getFullYear()}-${String(
                          now.getMonth() + 1
                        ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

                        setForm((prev) => ({
                          ...prev,
                          isSchedule: checked,
                          scheduleStart: checked && !prev.scheduleStart ? today : prev.scheduleStart,
                          scheduleEnd: checked && !prev.scheduleEnd ? today : prev.scheduleEnd,
                        }));
                      }}
                      className="w-4 h-4 rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                    />
                  </label>

                  {form.isSchedule && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 p-3 rounded-xl border border-indigo-200">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          시작일 *
                        </label>
                        <CustomDatePicker
                          value={form.scheduleStart}
                          onChange={(ymd) =>
                            setForm((prev) => ({
                              ...prev,
                              scheduleStart: ymd,
                              scheduleEnd:
                                prev.scheduleEnd && prev.scheduleEnd < ymd
                                  ? ymd
                                  : prev.scheduleEnd,
                            }))
                          }
                          placeholder="시작일 선택"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          완료 기한 (종료일) *
                        </label>
                        <CustomDatePicker
                          value={form.scheduleEnd}
                          minDate={form.scheduleStart}
                          onChange={(ymd) =>
                            setForm((prev) => ({ ...prev, scheduleEnd: ymd }))
                          }
                          placeholder="종료일 선택"
                        />
                      </div>
                    </div>
                  )}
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
                  disabled={savingNotice}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {savingNotice
                    ? '저장 중...'
                    : editingNotice
                    ? '수정사항 저장'
                    : '공지사항 등록하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* [모달 3] 시스템 팝업 대체용 커스텀 공지 삭제 확인 모달 */}
      {deleteTargetNotice && isMaster && (
        <div
          onClick={() => setDeleteTargetNotice(null)}
          className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-white/10"
          >
            <div className="px-5 py-4 text-white flex items-center justify-between">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-sky-300" />
                공지사항 삭제 확인
              </h4>
              <button
                type="button"
                onClick={() => setDeleteTargetNotice(null)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-100 p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-white border border-slate-300 space-y-1">
                <p className="text-xs font-extrabold text-[#0B1E3B] break-words">
                  “{deleteTargetNotice.title}”
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  이 공지사항을 삭제하시겠습니까? 삭제된 공지와 댓글은 복구할 수 없습니다.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTargetNotice(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={executeDeleteNotice}
                  className="px-4 py-2 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-sm cursor-pointer"
                >
                  삭제하기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
