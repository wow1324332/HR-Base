// src/components/SurveyBoard.jsx
import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ClipboardCheck,
  Plus,
  Link2,
  Check,
  Trash2,
  X,
  ImagePlus,
  Users,
  BarChart3,
  Download,
  ExternalLink,
  Lock,
  Unlock,
  ArrowLeft,
  ChevronDown,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';

const createDefaultQuestion = () => ({
  id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  title: '',
  type: 'SINGLE', // 'SINGLE' (단일선택) | 'MULTI' (복수선택) | 'TEXT' (주관식)
  optionsText: '', // 쉼표 또는 줄바꿈 구분 입력용
  required: true,
});

export default function SurveyBoard({ user, surveys = [] }) {
  // 설문 개설 모달 상태
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [allowCompanions, setAllowCompanions] = useState(true);
  const [guideImage, setGuideImage] = useState(null); // { name, rawFile }
  const [questions, setQuestions] = useState([
    {
      id: 'q_init_1',
      title: '원하시는 식사 코스(메뉴)를 선택해 주세요.',
      type: 'SINGLE',
      optionsText: '한우 안심 스테이크 코스\n활랍스터 & 해산물 코스\n채식(비건) 스페셜 코스',
      required: true,
    },
  ]);
  const [creating, setCreating] = useState(false);
  const imageInputRef = useRef(null);

  // 문항 유형 커스텀 셀렉터 열림 상태
  const [openTypeMenuId, setOpenTypeMenuId] = useState(null);

  // 복사 완료 토스트 피드백 (설문 ID 저장)
  const [copiedId, setCopiedId] = useState(null);

  // 삭제 인라인 확인 상태 (window.confirm 배제)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // 선택한 설문 상세 결과 뷰 상태
  const [activeSurveyId, setActiveSurveyId] = useState(null);
  const [responses, setResponses] = useState([]);
  const [seatDrafts, setSeatDrafts] = useState({});

  const activeSurvey = surveys.find((s) => s.id === activeSurveyId) || null;

  // 선택된 설문의 실시간 응답 구독
  useEffect(() => {
    if (!activeSurveyId) {
      setResponses([]);
      return;
    }
    const q = query(
      collection(db, 'hr_survey_responses'),
      where('surveyId', '==', activeSurveyId)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.updatedAtClient || 0) - (b.updatedAtClient || 0));
      setResponses(list);

      // 좌석번호 초기값 동기화
      const nextSeats = {};
      list.forEach((res) => {
        (res.attendees || []).forEach((att) => {
          nextSeats[`${res.id}__${att.id}`] = res.seatMap?.[att.id] || '';
        });
      });
      setSeatDrafts(nextSeats);
    });
    return () => unsub();
  }, [activeSurveyId]);

  const getSurveyUrl = (id) => `${window.location.origin}/?surveyId=${id}`;

  const handleCopyLink = (id) => {
    navigator.clipboard.writeText(getSurveyUrl(id));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 안내 이미지 선택 (선택사항 · 20MB 이하)
  const handleSelectImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      alert('이미지는 20MB 이하 파일로 선택해 주세요.');
      e.target.value = '';
      return;
    }
    setGuideImage({ name: file.name, rawFile: file });
    e.target.value = '';
  };

  // 문항 조작 헬퍼
  const addQuestion = () => {
    setQuestions((prev) => [...prev, createDefaultQuestion()]);
  };

  const removeQuestion = (qId) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((q) => q.id !== qId));
  };

  const updateQuestion = (qId, field, value) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, [field]: value } : q))
    );
  };

  // 새 설문 생성 저장
  const handleCreateSurvey = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;

    const formattedQuestions = questions
      .filter((q) => q.title.trim())
      .map((q) => {
        const options =
          q.type === 'TEXT'
            ? []
            : q.optionsText
                .split(/[\n,]/)
                .map((s) => s.trim())
                .filter(Boolean);
        return {
          id: q.id,
          title: q.title.trim(),
          type: q.type,
          options,
          required: Boolean(q.required),
        };
      });

    if (formattedQuestions.length === 0) {
      alert('최소 1개 이상의 질문을 입력해 주세요.');
      return;
    }
    const invalidChoice = formattedQuestions.find(
      (q) => q.type !== 'TEXT' && q.options.length < 1
    );
    if (invalidChoice) {
      alert(`'${invalidChoice.title}' 문항의 선택지를 1개 이상 입력해 주세요.`);
      return;
    }

    setCreating(true);
    try {
      let uploadedImg = null;
      if (guideImage?.rawFile) {
        uploadedImg = await uploadFileToStorage(guideImage.rawFile, 'survey_images');
      }

      const docRef = await addDoc(collection(db, 'hr_surveys'), {
        title: title.trim(),
        description: description.trim(),
        allowCompanions,
        imageUrl: uploadedImg?.url || null,
        imageName: uploadedImg?.name || null,
        questions: formattedQuestions,
        status: 'OPEN', // 'OPEN' | 'CLOSED'
        createdBy: user.name,
        createdAt: serverTimestamp(),
        createdAtClient: Date.now(),
      });

      setIsCreateOpen(false);
      setTitle('');
      setDescription('');
      setGuideImage(null);
      handleCopyLink(docRef.id);
    } catch (err) {
      console.error(err);
      alert('설문 생성 중 오류가 발생했습니다.');
    } finally {
      setCreating(false);
    }
  };

  // 마감 / 재오픈 토글
  const toggleSurveyStatus = async (surveyItem) => {
    const nextStatus = surveyItem.status === 'CLOSED' ? 'OPEN' : 'CLOSED';
    await updateDoc(doc(db, 'hr_surveys', surveyItem.id), { status: nextStatus });
  };

  // 설문 삭제
  const handleDeleteSurvey = async (surveyId) => {
    await deleteDoc(doc(db, 'hr_surveys', surveyId));
    setConfirmDeleteId(null);
    if (activeSurveyId === surveyId) setActiveSurveyId(null);
  };

  // 참석자 개별 좌석번호 저장 (포커스 해제 시 자동 저장)
  const handleSaveSeat = async (resDoc, attId, seatVal) => {
    const prevSeat = resDoc.seatMap?.[attId] || '';
    if (prevSeat === seatVal.trim()) return;
    try {
      await updateDoc(doc(db, 'hr_survey_responses', resDoc.id), {
        seatMap: {
          ...(resDoc.seatMap || {}),
          [attId]: seatVal.trim(),
        },
      });
    } catch (err) {
      console.error('좌석 저장 오류:', err);
    }
  };

  // 1인 1행 분리된 전체 참석자 플랫 리스트 생성 (본인 1번 카드의 직함 포함 성함을 최우선 기준으로 사용)
  const flatAttendees = responses.flatMap((res) => {
    const mainAttendeeName =
      res.attendees?.[0]?.name?.trim() || res.repName?.trim() || '';

    return (res.attendees || []).map((att, idx) => ({
      responseId: res.id,
      resDoc: res,
      isMain: idx === 0,
      repName: mainAttendeeName,
      phoneLast4: res.phoneLast4,
      commonMemo: res.commonMemo || '',
      updatedAtClient: res.updatedAtClient,
      attId: att.id,
      attendeeName: (att.name || '').trim(),
      relation: idx === 0 ? '본인' : (att.relation || '').trim() || '동반인',
      answers: att.answers || {},
      seat: res.seatMap?.[att.id] || '',
    }));
  });

  // 현장 서빙 및 결과 보고용 엑셀(CSV) 다운로드
  const handleExportCsv = () => {
    if (!activeSurvey) return;
    const qList = activeSurvey.questions || [];
    const headers = [
      '좌석번호',
      '기준 참석자(본인)',
      '참석자 성명',
      '구분(관계 상세)',
      ...qList.map((q) => q.title),
      '특이사항/메모',
      '연락처뒷자리',
    ];

    const escapeCsv = (val) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = flatAttendees.map((row) => {
      let csvAttendeeName = row.attendeeName;
      let csvRelation = row.relation;

      // 동반인 행일 경우: 성함과 관계 열 모두에 '누구의 동반인/배우자인지' 명확히 병기
      if (!row.isMain) {
        const isGenericName =
          !csvAttendeeName ||
          csvAttendeeName === row.relation ||
          ['배우자', '동반인', '가족', '처', '남편'].includes(csvAttendeeName);

        if (isGenericName) {
          csvAttendeeName = row.repName
            ? `${row.repName} ${row.relation}`
            : row.relation;
        } else if (row.repName && !csvAttendeeName.includes(row.repName)) {
          csvAttendeeName = `${csvAttendeeName} (${row.repName} 동반)`;
        }

        csvRelation = row.repName
          ? `${row.repName}의 ${row.relation}`
          : row.relation;
      }

      return [
        row.seat,
        row.repName,
        csvAttendeeName,
        csvRelation,
        ...qList.map((q) => {
          const ans = row.answers[q.id];
          return Array.isArray(ans) ? ans.join(', ') : ans || '';
        }),
        row.commonMemo,
        row.phoneLast4,
      ];
    });

    const csvContent =
      '\uFEFF' + // 한글 엑셀 깨짐 방지 BOM
      [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join(
        '\n'
      );

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeSurvey.title}_응답집계_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ============================================================================
  // [뷰 A] 특정 설문 클릭 시: 실시간 요약 집계 & 좌석 매핑 상세 화면
  // ============================================================================
  if (activeSurvey) {
    const isClosed = activeSurvey.status === 'CLOSED';

    return (
      <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
        {/* 상단 다크 네이비 컨트롤 헤더 */}
        <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveSurveyId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-extrabold text-white transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-sky-300" />
              <span>설문 목록으로</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyLink(activeSurvey.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-blue-50 text-xs font-extrabold text-[#0B1E3B] shadow-2xs transition cursor-pointer"
              >
                {copiedId === activeSurvey.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-blue-600" />
                    <span className="text-blue-700">링크 복사됨!</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>응답 링크 복사</span>
                  </>
                )}
              </button>

              <a
                href={getSurveyUrl(activeSurvey.id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-blue-100 hover:text-white transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>미리보기</span>
              </a>

              <button
                type="button"
                onClick={() => toggleSurveyStatus(activeSurvey)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  isClosed
                    ? 'bg-sky-400 hover:bg-sky-300 text-[#0B1E3B]'
                    : 'bg-[#071429]/90 hover:bg-[#071429] border border-white/15 text-blue-100'
                }`}
              >
                {isClosed ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" /> <span>설문 다시 열기</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-sky-300" /> <span>응답 마감하기</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={flatAttendees.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-40 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>엑셀(CSV) 다운로드</span>
              </button>
            </div>
          </div>

          <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                    isClosed
                      ? 'bg-white/15 text-blue-200 border border-white/15'
                      : 'bg-blue-500 text-white'
                  }`}
                >
                  {isClosed ? '마감됨' : '진행중'}
                </span>
                <h3 className="text-base font-extrabold text-white tracking-tight">
                  {activeSurvey.title}
                </h3>
              </div>
              <p className="text-xs text-blue-200/85 mt-1">
                응답 완료 <strong className="text-sky-300">{responses.length}팀</strong> · 총 참석 인원{' '}
                <strong className="text-sky-300">{flatAttendees.length}명</strong>
              </p>
            </div>
          </div>
        </div>

        {/* 베젤 내부 영역 */}
        <div className="p-3 sm:p-4 space-y-4">
          {/* 1. 객관식 문항별 수량 요약 카드 */}
          <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center gap-1.5 text-xs font-extrabold select-none">
              <BarChart3 className="w-3.5 h-3.5 text-sky-300" />
              <span>항목별 실시간 집계 요약</span>
            </div>

            <div className="p-4 bg-slate-100/90 grid grid-cols-1 md:grid-cols-2 gap-3">
              {(activeSurvey.questions || [])
                .filter((q) => q.type !== 'TEXT')
                .map((q) => {
                  const counts = {};
                  (q.options || []).forEach((opt) => {
                    counts[opt] = 0;
                  });
                  flatAttendees.forEach((att) => {
                    const ans = att.answers[q.id];
                    if (Array.isArray(ans)) {
                      ans.forEach((v) => {
                        counts[v] = (counts[v] || 0) + 1;
                      });
                    } else if (ans) {
                      counts[ans] = (counts[ans] || 0) + 1;
                    }
                  });

                  return (
                    <div
                      key={q.id}
                      className="p-3.5 rounded-xl bg-white border border-slate-300 shadow-2xs space-y-2.5"
                    >
                      <p className="text-xs font-extrabold text-[#0B1E3B]">{q.title}</p>
                      <div className="space-y-1.5">
                        {Object.entries(counts).map(([optName, cnt]) => (
                          <div
                            key={optName}
                            className="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                          >
                            <span className="font-semibold text-slate-700">{optName}</span>
                            <strong className="px-2 py-0.5 rounded-md bg-[#DBEAFE] text-[#1E3A8A] font-extrabold">
                              {cnt}명
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* 2. 개별 참석자 명단 & 좌석 번호 배정 표 카드 */}
          <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold select-none">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-sky-300" />
                참석자별 상세 선택 & 좌석 번호 매핑 ({flatAttendees.length}명)
              </span>
              <span className="text-[11px] text-blue-200 font-semibold">
                좌석번호 입력 후 칸 밖을 클릭하면 자동 저장됩니다
              </span>
            </div>

            {flatAttendees.length === 0 ? (
              <div className="py-16 text-center bg-slate-100/90 px-4">
                <p className="text-xs font-bold text-slate-500">
                  아직 접수된 설문 응답이 없습니다. 상단 [응답 링크 복사]로 링크를 전달해 보세요!
                </p>
              </div>
            ) : (
              <div className="custom-scrollbar overflow-x-auto bg-slate-100/90">
                <table className="w-full min-w-max text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0B1E3B] text-white whitespace-nowrap border-b border-slate-400/80">
                      <th className="py-3 px-3.5 font-extrabold w-28">좌석 / 테이블</th>
                      <th className="py-3 px-3.5 font-extrabold">참석자 성명</th>
                      <th className="py-3 px-3.5 font-extrabold text-center w-24">구분</th>
                      {(activeSurvey.questions || []).map((q, qIdx) => (
                        <th
                          key={q.id}
                          title={q.title}
                          className="py-3 px-3.5 font-extrabold"
                        >
                          <div className="max-w-[240px] truncate">
                            <span className="text-sky-300 mr-1">Q{qIdx + 1}.</span>
                            {q.title}
                          </div>
                        </th>
                      ))}
                      <th className="py-3 px-3.5 font-extrabold min-w-[160px]">
                        특이사항 메모
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {flatAttendees.map((row) => {
                      const draftKey = `${row.responseId}__${row.attId}`;
                      return (
                        <tr
                          key={draftKey}
                          className="hover:bg-blue-50/50 transition border-b border-slate-300/90"
                        >
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <input
                              type="text"
                              placeholder="예: A-1"
                              value={seatDrafts[draftKey] ?? ''}
                              onChange={(e) =>
                                setSeatDrafts((prev) => ({
                                  ...prev,
                                  [draftKey]: e.target.value,
                                }))
                              }
                              onBlur={(e) =>
                                handleSaveSeat(row.resDoc, row.attId, e.target.value)
                              }
                              className="w-24 px-2.5 py-1 rounded-lg bg-slate-100 focus:bg-white border border-slate-300 focus:border-blue-600 text-xs font-extrabold text-[#0B1E3B] focus:outline-none"
                            />
                          </td>
                          <td className="py-2.5 px-3.5 font-extrabold text-[#0B1E3B] whitespace-nowrap">
                            {row.attendeeName}
                            {row.relation !== '본인' && (
                              <span className="ml-1.5 text-[11px] font-semibold text-slate-500">
                                ({row.repName} 동반)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap text-center">
                            <span
                              className={`inline-flex items-center justify-center whitespace-nowrap px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                                row.relation === '본인'
                                  ? 'bg-[#0B1E3B] text-white'
                                  : 'bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD]'
                              }`}
                            >
                              {row.relation}
                            </span>
                          </td>
                          {(activeSurvey.questions || []).map((q) => {
                            const ans = row.answers[q.id];
                            return (
                              <td
                                key={q.id}
                                className="py-2.5 px-3.5 font-bold text-[#0B1E3B] whitespace-nowrap"
                              >
                                {Array.isArray(ans) ? ans.join(', ') : ans || '-'}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-3.5 text-slate-600 whitespace-nowrap">
                            {row.commonMemo || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // [뷰 B] 기본 화면: 설문조사 목록 및 새 설문 개설
  // ============================================================================
  return (
    <div className="bg-[#DCE5F2] rounded-2xl border border-slate-300 shadow-[0_10px_28px_-8px_rgba(11,30,59,0.18)] overflow-hidden">
      {/* 상단 다크 네이비 컨트롤 헤더 */}
      <div className="p-5 bg-gradient-to-r from-[#0B1E3B] via-[#102A52] to-[#17376E] text-white border-b border-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-white tracking-tight">
              외부 링크형 설문조사 관리
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-extrabold text-sky-300">
              총 {surveys.length}건
            </span>
          </div>
          <p className="text-xs text-blue-200/80 mt-0.5">
            회식 메뉴 조사·행사 참석·의견 수렴용 설문 링크를 생성하고 모바일/PC 응답을 실시간 집계합니다.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold shadow-sm transition cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>새 설문 만들기</span>
        </button>
      </div>

      {/* 베젤 내부 및 설문 목록 카드 */}
      <div className="p-3 sm:p-4">
        <div className="bg-white rounded-xl border border-slate-400/80 shadow-sm overflow-hidden">
          {/* 목록 서브 헤더 바 */}
          <div className="px-4 py-2.5 bg-[#132C52] text-white border-b border-slate-400/80 flex items-center justify-between text-xs font-extrabold select-none">
            <span>진행 상태 · 설문조사 제목</span>
            <span className="hidden sm:inline text-blue-200">공유 · 집계 관리</span>
          </div>

          {/* 설문 목록 바디 (슬레이트 바탕 + 하단 경계선 마감) */}
          <div className="bg-slate-100/90 min-h-[360px]">
            {surveys.length === 0 ? (
              <div className="py-20 text-center px-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-500 flex items-center justify-center mx-auto mb-3">
                  <ClipboardCheck className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1E3B]">생성된 설문조사가 없습니다.</p>
                <p className="text-xs text-slate-400 mt-1">
                  우측 상단 [새 설문 만들기]를 눌러 문자·카톡으로 공유할 설문 링크를 발급해 보세요.
                </p>
              </div>
            ) : (
              surveys.map((sv) => {
                const isClosed = sv.status === 'CLOSED';
                return (
                  <div
                    key={sv.id}
                    onClick={() => setActiveSurveyId(sv.id)}
                    className={`px-4 py-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300/90 cursor-pointer group ${
                      isClosed
                        ? 'bg-slate-100/80 hover:bg-slate-200/60'
                        : 'bg-white hover:bg-blue-50/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                          isClosed
                            ? 'bg-slate-200 text-slate-600 border border-slate-300'
                            : 'bg-[#2563EB] text-white shadow-2xs'
                        }`}
                      >
                        {!isClosed && <span className="w-1.5 h-1.5 rounded-full bg-sky-200" />}
                        {isClosed ? '마감됨' : '진행중'}
                      </span>

                      {sv.allowCompanions && (
                        <span className="px-2 py-0.5 rounded-md bg-[#DBEAFE] text-[#1E3A8A] border border-[#93C5FD] text-[11px] font-extrabold shrink-0">
                          동반인 개별선택 지원
                        </span>
                      )}

                      <span
                        className={`text-sm font-extrabold transition truncate ${
                          isClosed
                            ? 'text-slate-500 group-hover:text-slate-800'
                            : 'text-[#0B1E3B] group-hover:text-blue-700'
                        }`}
                      >
                        {sv.title}
                      </span>

                      <span className="text-[11px] text-slate-500 font-semibold shrink-0">
                        · 문항 {(sv.questions || []).length}개
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleCopyLink(sv.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#2563EB] border border-slate-300 hover:border-[#2563EB] text-[#0B1E3B] hover:text-white text-xs font-extrabold transition cursor-pointer"
                      >
                        {copiedId === sv.id ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>복사됨</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5" />
                            <span>링크 복사</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveSurveyId(sv.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1E3B] hover:bg-[#1E3A8A] text-white text-xs font-extrabold shadow-2xs transition cursor-pointer"
                      >
                        집계 · 좌석배정
                      </button>

                      {confirmDeleteId === sv.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteSurvey(sv.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            삭제확정
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            취소
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(sv.id)}
                          title="설문 삭제"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#1E3A8A] border border-slate-300 hover:border-[#1E3A8A] text-slate-600 hover:text-white transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* [모달] 새 범용 설문조사 개설 모달 */}
      {isCreateOpen && (
        <div
          onClick={() => setIsCreateOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#0B1E3B] w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="bg-[#0B1E3B] text-white px-5 py-4 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-400" />
                새 설문조사 만들기 (외부 공유 링크 자동 생성)
              </h4>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-blue-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateSurvey}
              className="custom-scrollbar bg-slate-100 p-5 space-y-4 overflow-y-auto"
            >
              {/* 기본 제목 / 안내문 / 옵션 */}
              <div className="p-4 rounded-xl bg-slate-200/90 space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-[#0B1E3B] mb-1">
                    설문 제목 *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="예: 2026 임원 부부동반 만찬 메뉴 사전 조사"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    상단 안내 문구 (선택)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="일시, 장소, 안내 말씀 등을 적어주시면 설문 상단에 표시됩니다."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                  />
                </div>

                {/* 동반인 개별 응답 허용 토글 */}
                <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-300 cursor-pointer">
                  <div>
                    <span className="block text-xs font-extrabold text-[#0B1E3B]">
                      동반 가족 / 참석자 개별 추가 버튼 활성화
                    </span>
                    <span className="text-[11px] text-slate-500">
                      켜두면 응답자가 배우자·가족을 추가해 각자 메뉴를 따로 고를 수 있습니다
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowCompanions}
                    onChange={(e) => setAllowCompanions(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                  />
                </label>

                {/* 안내/메뉴판 이미지 첨부 (선택사항) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-extrabold text-slate-700">
                      안내 이미지 / 메뉴판 첨부 (선택사항 — 첨부 안 해도 무방)
                    </label>
                    {guideImage && (
                      <button
                        type="button"
                        onClick={() => setGuideImage(null)}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        첨부 취소
                      </button>
                    )}
                  </div>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleSelectImage}
                    className="hidden"
                  />
                  <div
                    onClick={() => imageInputRef.current?.click()}
                    className="border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white rounded-xl p-3 text-center cursor-pointer transition"
                  >
                    <ImagePlus className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                    <p className="text-xs font-bold text-slate-700 truncate">
                      {guideImage ? guideImage.name : '클릭하여 이미지 선택 (생략 가능)'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 설문 문항 빌더 */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#0B1E3B]">
                    설문 질문 항목 구성 ({questions.length}개)
                  </span>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>질문 추가</span>
                  </button>
                </div>

                {questions.map((q, idx) => {
                  const typeLabels = {
                    SINGLE: '단일 선택 (객관식)',
                    MULTI: '복수 선택 (다중체크)',
                    TEXT: '주관식 단답형',
                  };

                  return (
                    <div
                      key={q.id}
                      className="p-4 rounded-xl bg-white border border-slate-300 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-blue-700">
                          질문 {idx + 1}
                        </span>

                        <div className="flex items-center gap-2">
                          {/* 커스텀 문항 타입 셀렉터 */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenTypeMenuId(openTypeMenuId === q.id ? null : q.id)
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] font-extrabold text-[#0B1E3B] flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>{typeLabels[q.type]}</span>
                              <ChevronDown className="w-3 h-3 text-slate-500" />
                            </button>

                            {openTypeMenuId === q.id && (
                              <div className="absolute right-0 mt-1 w-36 bg-white border border-slate-200 rounded-xl shadow-lg p-1 z-20">
                                {Object.entries(typeLabels).map(([tKey, tLabel]) => (
                                  <button
                                    key={tKey}
                                    type="button"
                                    onClick={() => {
                                      updateQuestion(q.id, 'type', tKey);
                                      setOpenTypeMenuId(null);
                                    }}
                                    className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-bold cursor-pointer ${
                                      q.type === tKey
                                        ? 'bg-blue-50 text-blue-700'
                                        : 'text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    {tLabel}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {questions.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeQuestion(q.id)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        type="text"
                        required
                        placeholder="질문을 입력하세요 (예: 스테이크 굽기 정도를 선택해 주세요)"
                        value={q.title}
                        onChange={(e) => updateQuestion(q.id, 'title', e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                      />

                      {q.type !== 'TEXT' && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">
                            선택지 입력 (엔터 줄바꿈 또는 쉼표로 구분)
                          </label>
                          <textarea
                            rows={3}
                            placeholder={'예:\n한우 안심 스테이크\n활랍스터 코스\n연어 스테이크'}
                            value={q.optionsText}
                            onChange={(e) =>
                              updateQuestion(q.id, 'optionsText', e.target.value)
                            }
                            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 resize-none"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {creating ? '생성 중...' : '설문 생성 및 링크 복사하기'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
