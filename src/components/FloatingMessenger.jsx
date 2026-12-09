// src/components/FloatingMessenger.jsx
import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  writeBatch,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import {
  MessageSquare,
  X,
  Send,
  Plus,
  Users,
  ArrowLeft,
  Check,
  Building2,
  Trash2,
  Paperclip,
  FileText,
  Download,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';
import { ROLES, BRANCH_LIST } from '../constants';

const CHAT_FILE_ACCEPT =
  'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.hwp,.hwpx,.ppt,.pptx,.txt,.zip';

export default function FloatingMessenger({ user, memberUsers = [] }) {
  const isMaster = user.role === ROLES.MASTER;

  // 현재 접속자 고유 키 (MASTER는 'MASTER'로 고정해 일관성 유지, MEMBER는 empNo 기준)
  const myKey = isMaster ? 'MASTER' : user.empNo || user.uid;

  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState('LIST'); // 'LIST' | 'ROOM' | 'CREATE'
  const [rooms, setRooms] = useState([]);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgText, setMsgText] = useState('');
  const [pendingFile, setPendingFile] = useState(null); // { name, rawFile, isImage }
  const [sending, setSending] = useState(false);

  // [MASTER 전용] 새 대화 / 단체 채팅 초대 상태
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [deleteTargetRoom, setDeleteTargetRoom] = useState(null);
  const [deletingRoom, setDeletingRoom] = useState(false);

  const bottomRef = useRef(null);
  const chatFileInputRef = useRef(null);

  // 승인 완료된(APPROVED) 정식 지사 회원 목록만 추출
  const approvedMembers = memberUsers.filter((m) => m.status === 'APPROVED');

  // 1. 내 소속 채팅방 실시간 구독 (hr_chat_rooms)
  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'hr_chat_rooms'), (snap) => {
      const allRooms = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

      // 내가 참여자(participantKeys)에 포함된 방만 필터링 후 최신 대화순 정렬
      const myRooms = allRooms
        .filter((r) => Array.isArray(r.participantKeys) && r.participantKeys.includes(myKey))
        .sort((a, b) => (b.updatedAtClient || 0) - (a.updatedAtClient || 0));

      setRooms(myRooms);
    });

    return () => unsubscribe();
  }, [myKey]);

  // 2. [MEMBER 전용] 본사 HR 총괄과의 기본 1:1 직통방 자동 보장
  useEffect(() => {
    if (isMaster || !myKey) return;
    const dmRoomId = `dm_${myKey}`;
    const exists = rooms.some((r) => r.id === dmRoomId);

    if (!exists && isOpen) {
      setDoc(
        doc(db, 'hr_chat_rooms', dmRoomId),
        {
          type: 'DIRECT',
          title: `${user.name} (${user.branch})`,
          participantKeys: ['MASTER', myKey],
          participantsInfo: [
            { key: 'MASTER', name: '본사 HR 총괄', branch: '본사' },
            { key: myKey, name: user.name, branch: user.branch },
          ],
          lastMessage: '본사 HR 총괄과의 1:1 직통 대화방입니다.',
          updatedAtClient: Date.now(),
          unreadCounts: { MASTER: 0, [myKey]: 0 },
        },
        { merge: true }
      ).catch(console.error);
    }
  }, [isMaster, myKey, isOpen, rooms, user.name, user.branch]);

  // 3. 현재 열려있는 채팅방 메시지 실시간 구독 + 읽음 처리
  useEffect(() => {
    if (!isOpen || view !== 'ROOM' || !activeRoomId) {
      setMessages([]);
      return;
    }

    // 방 입장 시 내 안 읽은 카운트 0으로 초기화
    updateDoc(doc(db, 'hr_chat_rooms', activeRoomId), {
      [`unreadCounts.${myKey}`]: 0,
    }).catch(() => {});

    const q = query(
      collection(db, 'hr_chat_rooms', activeRoomId, 'messages'),
      orderBy('createdAtClient', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setMessages(list);

      // 방을 보고 있는 중에 새 메시지가 오면 즉시 읽음 처리 유지
      updateDoc(doc(db, 'hr_chat_rooms', activeRoomId), {
        [`unreadCounts.${myKey}`]: 0,
      }).catch(() => {});
    });

    return () => unsubscribe();
  }, [isOpen, view, activeRoomId, myKey]);

  // 새 메시지 수신 시 스크롤 하단 이동
  useEffect(() => {
    if (view === 'ROOM') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, view]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || null;

  // 전체 안 읽은 메시지 합계
  const totalUnread = rooms.reduce(
    (sum, r) => sum + (r.unreadCounts?.[myKey] || 0),
    0
  );

  // 권한에 맞는 채팅방 표시 이름 반환
  const getRoomDisplayName = (room) => {
    if (!room) return '';
    if (room.type === 'GROUP') return room.title || '단체 대화방';
    if (isMaster) {
      const target = room.participantsInfo?.find((p) => p.key !== 'MASTER');
      return target ? `${target.name} (${target.branch})` : room.title;
    }
    return '본사 HR 총괄 (1:1 문의)';
  };

  // [MASTER 전용] 회원 선택 토글
  const toggleSelectMember = (empNo) => {
    setSelectedMembers((prev) =>
      prev.includes(empNo) ? prev.filter((k) => k !== empNo) : [...prev, empNo]
    );
  };

  // [MASTER 전용] 1:1 대화 또는 단체 채팅방 개설 실행
  const handleCreateRoom = async () => {
    if (selectedMembers.length === 0) return;

    const chosenObjs = approvedMembers.filter((m) =>
      selectedMembers.includes(m.empNo)
    );

    // 1명 선택 시: 기존 1:1 방(`dm_아이디`)으로 연결 또는 생성
    if (chosenObjs.length === 1) {
      const target = chosenObjs[0];
      const dmRoomId = `dm_${target.empNo}`;
      const existing = rooms.find((r) => r.id === dmRoomId);

      if (!existing) {
        await setDoc(doc(db, 'hr_chat_rooms', dmRoomId), {
          type: 'DIRECT',
          title: `${target.name} (${target.branch})`,
          participantKeys: ['MASTER', target.empNo],
          participantsInfo: [
            { key: 'MASTER', name: '본사 HR 총괄', branch: '본사' },
            { key: target.empNo, name: target.name, branch: target.branch },
          ],
          lastMessage: '대화를 시작해 보세요.',
          updatedAtClient: Date.now(),
          unreadCounts: { MASTER: 0, [target.empNo]: 0 },
        });
      }
      setSelectedMembers([]);
      setActiveRoomId(dmRoomId);
      setView('ROOM');
      return;
    }

    // 2명 이상 선택 시: 새 단체 채팅방 생성
    const defaultTitle =
      groupTitle.trim() ||
      `${chosenObjs[0].name} 외 ${chosenObjs.length - 1}명 단체방`;

    const participantKeys = ['MASTER', ...chosenObjs.map((m) => m.empNo)];
    const participantsInfo = [
      { key: 'MASTER', name: '본사 HR 총괄', branch: '본사' },
      ...chosenObjs.map((m) => ({
        key: m.empNo,
        name: m.name,
        branch: m.branch,
      })),
    ];

    const unreadInit = {};
    participantKeys.forEach((k) => {
      unreadInit[k] = k === 'MASTER' ? 0 : 1;
    });

    const newRoomRef = await addDoc(collection(db, 'hr_chat_rooms'), {
      type: 'GROUP',
      title: defaultTitle,
      participantKeys,
      participantsInfo,
      lastMessage: `본사 HR 총괄님이 단체 대화를 개설했습니다.`,
      updatedAtClient: Date.now(),
      unreadCounts: unreadInit,
      createdAt: serverTimestamp(),
    });

    // 시스템 안내 메시지 첫 줄 등록
    await addDoc(collection(db, 'hr_chat_rooms', newRoomRef.id, 'messages'), {
      senderKey: 'SYSTEM',
      senderName: '시스템',
      text: `초대 멤버: ${chosenObjs.map((m) => `${m.name}(${m.branch})`).join(', ')}`,
      createdAtClient: Date.now(),
    });

    setSelectedMembers([]);
    setGroupTitle('');
    setActiveRoomId(newRoomRef.id);
    setView('ROOM');
  };

  // 첨부 파일 선택 (이미지 + 모든 일반 문서 허용 · 20MB 이하)
  const handleSelectChatFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      alert('첨부 파일은 20MB 이하로 선택해 주세요.');
      e.target.value = '';
      return;
    }
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name);
    setPendingFile({ name: file.name, rawFile: file, isImage });
    e.target.value = '';
  };

  // 메시지 및 첨부파일 전송
  const handleSendMessage = async (e) => {
    e.preventDefault();
    const trimmed = msgText.trim();
    if ((!trimmed && !pendingFile) || !activeRoom || sending) return;

    const fileToUpload = pendingFile;
    setSending(true);
    setMsgText('');
    setPendingFile(null);

    try {
      let attachment = null;
      if (fileToUpload?.rawFile) {
        const uploaded = await uploadFileToStorage(
          fileToUpload.rawFile,
          `chat_files/${activeRoom.id}`
        );
        attachment = {
          name: uploaded.name || fileToUpload.name,
          url: uploaded.url,
          isImage: fileToUpload.isImage,
        };
      }

      await addDoc(collection(db, 'hr_chat_rooms', activeRoom.id, 'messages'), {
        senderKey: myKey,
        senderName: isMaster ? `${user.name} (본사)` : user.name,
        senderBranch: user.branch,
        text: trimmed,
        attachment,
        createdAt: serverTimestamp(),
        createdAtClient: Date.now(),
      });

      // 나를 제외한 다른 참여자들의 안 읽은 메시지 수 +1 증가
      const previewLabel = trimmed
        ? trimmed
        : attachment?.isImage
        ? `📷 사진: ${attachment.name}`
        : `📎 파일: ${attachment?.name || '첨부파일'}`;

      const roomUpdates = {
        lastMessage: previewLabel,
        updatedAtClient: Date.now(),
      };
      (activeRoom.participantKeys || []).forEach((k) => {
        if (k !== myKey) {
          roomUpdates[`unreadCounts.${k}`] = increment(1);
        }
      });

      await updateDoc(doc(db, 'hr_chat_rooms', activeRoom.id), roomUpdates);
    } catch (err) {
      console.error('메시지 전송 오류:', err);
      alert('메시지 또는 파일 전송 중 오류가 발생했습니다.');
    } finally {
      setSending(false);
    }
  };

  // [MASTER 전용] 채팅방 삭제 확인 모달 열기
  const handleDeleteRoom = (room) => {
    if (!isMaster || !room) return;
    setDeleteTargetRoom(room);
  };

  // [MASTER 전용] 하위 messages 컬렉션까지 완전히 일괄 삭제 실행
  const executeDeleteRoom = async () => {
    if (!deleteTargetRoom || deletingRoom) return;
    setDeletingRoom(true);
    try {
      const roomId = deleteTargetRoom.id;
      const msgSnap = await getDocs(
        collection(db, 'hr_chat_rooms', roomId, 'messages')
      );

      // Firestore batch 한도(500건) 대응 분할 삭제
      const docs = msgSnap.docs;
      for (let i = 0; i < docs.length; i += 450) {
        const batch = writeBatch(db);
        docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }

      await deleteDoc(doc(db, 'hr_chat_rooms', roomId));
      setDeleteTargetRoom(null);
      setActiveRoomId(null);
      setView('LIST');
    } catch (err) {
      console.error('대화방 삭제 오류:', err);
    } finally {
      setDeletingRoom(false);
    }
  };

  const formatTime = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end select-none">
      {/* 펼쳐진 메신저 창 (모바일 화면 폭·높이 자동 맞춤) */}
      {isOpen && (
        <div className="relative mb-2.5 sm:mb-3 w-[calc(100vw-2rem)] sm:w-[390px] h-[min(540px,calc(100dvh-7.5rem))] bg-[#0B1E3B] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          {/* 상단 다크 네이비 헤더 */}
          <div className="bg-[#0B1E3B] text-white px-4 py-3.5 flex items-center justify-between shrink-0 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              {view !== 'LIST' ? (
                <button
                  type="button"
                  onClick={() => {
                    setView('LIST');
                    setActiveRoomId(null);
                  }}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-blue-200 hover:text-white transition cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div className="p-1.5 rounded-lg bg-blue-600 text-white shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
              )}

              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-extrabold truncate">
                  {view === 'LIST' && 'HR Base 실시간 메신저'}
                  {view === 'CREATE' && '대화 상대 초대 (1:1 / 단체)'}
                  {view === 'ROOM' && getRoomDisplayName(activeRoom)}
                </h4>
                {view === 'ROOM' && activeRoom?.type === 'GROUP' && (
                  <p className="text-[10px] text-blue-200/80 truncate">
                    참여 {activeRoom.participantKeys?.length || 0}명
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* MASTER 전용: 목록 화면에서 [+ 대화 생성] 버튼 */}
              {isMaster && view === 'LIST' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMembers([]);
                    setGroupTitle('');
                    setView('CREATE');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-extrabold transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>대화 생성</span>
                </button>
              )}

              {/* MASTER 전용: 대화방 안에서 방 삭제 버튼 */}
              {isMaster && view === 'ROOM' && activeRoom && (
                <button
                  type="button"
                  onClick={() => handleDeleteRoom(activeRoom)}
                  title="대화방 삭제"
                  className="p-1.5 rounded-lg text-blue-200/70 hover:bg-rose-500/20 hover:text-rose-300 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* VIEW 1: 채팅방 목록 화면 */}
          {view === 'LIST' && (
            <div className="flex-1 bg-slate-100 p-3 space-y-2 overflow-y-auto">
              {rooms.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4">
                  <MessageSquare className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-xs font-bold text-slate-700">
                    진행 중인 대화가 없습니다.
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isMaster
                      ? '우측 상단 [대화 생성] 버튼을 눌러 지사 담당자와 1:1 또는 단체 대화를 시작해 보세요.'
                      : '잠시 후 본사 HR 총괄 직통 대화방이 연결됩니다.'}
                  </p>
                </div>
              ) : (
                rooms.map((room) => {
                  const unread = room.unreadCounts?.[myKey] || 0;
                  const isGroup = room.type === 'GROUP';
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => {
                        setActiveRoomId(room.id);
                        setView('ROOM');
                      }}
                      className="w-full p-3.5 rounded-xl bg-white hover:bg-blue-50/70 border border-slate-300/90 shadow-sm flex items-center justify-between gap-3 text-left transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${
                            isGroup ? 'bg-indigo-600' : 'bg-[#0B1E3B]'
                          }`}
                        >
                          {isGroup ? (
                            <Users className="w-4 h-4" />
                          ) : (
                            <MessageSquare className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {isGroup && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[10px] font-extrabold shrink-0">
                                단체
                              </span>
                            )}
                            <p className="text-xs font-extrabold text-slate-900 truncate">
                              {getRoomDisplayName(room)}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {room.lastMessage || '대화를 시작해 보세요.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-[10px] text-slate-400 font-semibold">
                          {formatTime(room.updatedAtClient)}
                        </span>
                        {unread > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                            {unread}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* VIEW 2: [MASTER 전용] 회원 선택 및 1:1 · 단체방 개설 화면 */}
          {view === 'CREATE' && isMaster && (
            <div className="flex-1 bg-slate-100 flex flex-col overflow-hidden">
              {/* 사업장 필터 */}
              <div className="p-3 bg-slate-200/80 border-b border-slate-300 flex flex-wrap gap-1">
                {['ALL', ...BRANCH_LIST].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBranchFilter(b)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      branchFilter === b
                        ? 'bg-[#0B1E3B] text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {b === 'ALL' ? '전체' : b}
                  </button>
                ))}
              </div>

              {/* 2명 이상 선택 시 단체방 이름 입력칸 자동 표시 */}
              {selectedMembers.length >= 2 && (
                <div className="px-3 pt-3">
                  <input
                    type="text"
                    placeholder="단체 채팅방 이름 입력 (미입력 시 자동 생성)"
                    value={groupTitle}
                    onChange={(e) => setGroupTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-indigo-400 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              )}

              {/* 승인 회원 체크 리스트 */}
              <div className="flex-1 p-3 space-y-2 overflow-y-auto">
                {approvedMembers
                  .filter((m) =>
                    branchFilter === 'ALL' ? true : m.branch === branchFilter
                  )
                  .map((member) => {
                    const checked = selectedMembers.includes(member.empNo);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => toggleSelectMember(member.empNo)}
                        className={`w-full p-3 rounded-xl border flex items-center justify-between transition cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-blue-600 shadow-sm'
                            : 'bg-white border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 text-[#0B1E3B] text-[11px] font-extrabold">
                            <Building2 className="w-3 h-3 text-blue-600" />
                            {member.branch}
                          </span>
                          <span className="text-xs font-extrabold text-slate-900">
                            {member.name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({member.empNo})
                          </span>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                            checked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}

                {approvedMembers.length === 0 && (
                  <p className="text-center text-xs text-slate-500 py-12">
                    가입 승인 완료된 지사 회원이 없습니다.
                  </p>
                )}
              </div>

              {/* 하단 개설 버튼 */}
              <div className="p-3 bg-slate-200/90 border-t border-slate-300">
                <button
                  type="button"
                  disabled={selectedMembers.length === 0}
                  onClick={handleCreateRoom}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                >
                  {selectedMembers.length <= 1
                    ? '1:1 대화 시작하기'
                    : `${selectedMembers.length}명 초대하여 단체방 개설`}
                </button>
              </div>
            </div>
          )}

          {/* VIEW 3: 실시간 대화방 화면 */}
          {view === 'ROOM' && activeRoom && (
            <div className="flex-1 bg-slate-100 flex flex-col overflow-hidden">
              {/* 말풍선 영역 */}
              <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto select-text">
                {messages.map((msg) => {
                  if (msg.senderKey === 'SYSTEM') {
                    return (
                      <div key={msg.id} className="text-center my-2">
                        <span className="inline-block px-3 py-1 rounded-full bg-slate-200 text-slate-600 text-[10px] font-bold">
                          {msg.text}
                        </span>
                      </div>
                    );
                  }

                  const isMine = msg.senderKey === myKey;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      {!isMine && (
                        <span className="text-[10px] font-extrabold text-slate-600 mb-1 px-1">
                          {msg.senderName}
                          {msg.senderBranch && msg.senderKey !== 'MASTER'
                            ? ` · ${msg.senderBranch}`
                            : ''}
                        </span>
                      )}
                      <div
                        className={`flex items-end gap-1.5 max-w-[84%] min-w-0 ${
                          isMine ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        <div
                          className={`min-w-0 max-w-full px-3.5 py-2 rounded-2xl text-xs leading-relaxed break-words shadow-xs space-y-1.5 ${
                            isMine
                              ? 'bg-blue-600 text-white font-medium rounded-br-sm'
                              : 'bg-white border border-slate-300 text-slate-900 font-medium rounded-bl-sm'
                          }`}
                        >
                          {/* 첨부 파일(이미지 미리보기 또는 문서 다운로드 카드) */}
                          {msg.attachment?.url && (
                            msg.attachment.isImage ? (
                              <a
                                href={msg.attachment.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block overflow-hidden rounded-xl border border-black/10"
                              >
                                <img
                                  src={msg.attachment.url}
                                  alt={msg.attachment.name}
                                  className="max-h-44 w-auto object-cover"
                                />
                              </a>
                            ) : (
                              <a
                                href={msg.attachment.url}
                                target="_blank"
                                rel="noreferrer"
                                download={msg.attachment.name}
                                title={msg.attachment.name}
                                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl min-w-0 max-w-full transition ${
                                  isMine
                                    ? 'bg-blue-700/80 hover:bg-blue-800 text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-[#0B1E3B]'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate font-bold text-[11px]">
                                    {msg.attachment.name}
                                  </span>
                                </div>
                                <Download className="w-3.5 h-3.5 shrink-0 opacity-80" />
                              </a>
                            )
                          )}

                          {msg.text && <p className="break-words">{msg.text}</p>}
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatTime(msg.createdAtClient)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {/* 선택된 첨부파일 미리보기 바 (긴 파일명 말줄임 적용) */}
              {pendingFile && (
                <div className="px-3 py-2 bg-blue-50 border-t border-blue-200 flex items-center justify-between gap-2 text-xs min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 text-blue-800">
                    <Paperclip className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                    <span title={pendingFile.name} className="font-bold truncate">
                      {pendingFile.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* 하단 메시지 입력 + 문서/이미지 첨부 폼 */}
              <form
                onSubmit={handleSendMessage}
                className="p-2.5 sm:p-3 bg-slate-200/90 border-t border-slate-300 flex items-center gap-1.5 sm:gap-2 shrink-0"
              >
                <input
                  ref={chatFileInputRef}
                  type="file"
                  accept={CHAT_FILE_ACCEPT}
                  onChange={handleSelectChatFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  title="문서 또는 이미지 첨부"
                  className="p-2.5 rounded-xl bg-white hover:bg-blue-50 border border-slate-300 text-slate-600 hover:text-blue-600 transition cursor-pointer shrink-0"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="메시지 또는 파일 전송..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={(!msgText.trim() && !pendingFile) || sending}
                  className="p-2.5 rounded-xl bg-[#0B1E3B] hover:bg-blue-700 disabled:opacity-40 text-white transition cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* 메신저 내부 커스텀 대화방 삭제 확인 모달 */}
          {deleteTargetRoom && (
            <div
              onClick={() => !deletingRoom && setDeleteTargetRoom(null)}
              className="absolute inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-5"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-[#0B1E3B] rounded-2xl shadow-2xl border border-white/15 overflow-hidden"
              >
                <div className="px-4 py-3 text-white flex items-center justify-between border-b border-white/10">
                  <h5 className="text-xs font-extrabold flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5 text-sky-300" />
                    대화방 및 기록 삭제
                  </h5>
                  <button
                    type="button"
                    disabled={deletingRoom}
                    onClick={() => setDeleteTargetRoom(null)}
                    className="text-blue-200 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="bg-slate-100 p-4 space-y-3.5">
                  <div className="p-3 rounded-xl bg-white border border-slate-300 space-y-1">
                    <p className="text-xs font-extrabold text-[#0B1E3B] truncate">
                      {getRoomDisplayName(deleteTargetRoom)}
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      대화방과 이전 대화 내용이 모두 영구 삭제됩니다. 계속하시겠습니까?
                    </p>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={deletingRoom}
                      onClick={() => setDeleteTargetRoom(null)}
                      className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={deletingRoom}
                      onClick={executeDeleteRoom}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {deletingRoom ? '삭제 중...' : '완전 삭제'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 우측 하단 플로팅 런처 버튼 */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative h-12 sm:h-14 px-4 sm:px-5 rounded-full bg-[#0B1E3B] hover:bg-blue-700 text-white shadow-xl border border-blue-800/60 flex items-center gap-2 sm:gap-2.5 transition-all cursor-pointer"
      >
        <MessageSquare className="w-5 h-5 text-blue-400" />
        <span className="text-xs font-extrabold tracking-tight">메신저</span>

        {totalUnread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold flex items-center justify-center shadow-md">
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        )}
      </button>
    </div>
  );
}
