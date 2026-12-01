// src/components/PublicSurveyForm.jsx
import React, { useState, useEffect } from 'react';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Plus,
  Trash2,
  User,
  Users,
  Lock,
  Check,
  Sparkles,
  ZoomIn,
  X,
  Edit3,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { COMPANY_INFO } from '../constants';

const createEmptyAttendee = (roleLabel = '본인') => ({
  id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  name: '',
  relation: roleLabel, // '본인' | '배우자' | '가족' 등
  answers: {},
});

export default function PublicSurveyForm({ surveyId }) {
  const [loading, setLoading] = useState(true);
  const [survey, setSurvey] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  // 중복 방지 및 수정 조회를 위한 응답자 식별 정보
  const [repName, setRepName] = useState('');
  const [phoneLast4, setPhoneLast4] = useState('');
  const [isVerified, setIsVerified] = useState(false);
  const [isEditLoaded, setIsEditLoaded] = useState(false);

  // 참석자별 응답 배열 (기본: 본인 1명)
  const [attendees, setAttendees] = useState([createEmptyAttendee('본인')]);
  const [commonMemo, setCommonMemo] = useState('');

  // 제출 상태 및 이미지 확대 모달
  const [submitting, setSubmitting] = useState(false);
  const [submittedDone, setSubmittedDone] = useState(false);
  const [formNotice, setFormNotice] = useState('');
  const [zoomImageOpen, setZoomImageOpen] = useState(false);

  // 설문 정보 불러오기
  useEffect(() => {
    const fetchSurvey = async () => {
      try {
        const snap = await getDoc(doc(db, 'hr_surveys', surveyId));
        if (!snap.exists()) {
          setErrorMsg('존재하지 않거나 삭제된 설문 링크입니다.');
        } else {
          setSurvey({ id: snap.id, ...snap.data() });
        }
      } catch (err) {
        console.error(err);
        setErrorMsg('설문 데이터를 불러오는 중 네트워크 오류가 발생했습니다.');
      } finally {
        setLoading(false);
      }
    };
    fetchSurvey();
  }, [surveyId]);

  // 성함 + 연락처 뒷 4자리로 기존 응답 내역 확인 후 설문 진입
  const handleStartOrLoad = async (e) => {
    e.preventDefault();
    const cleanName = repName.trim();
    const cleanPhone = phoneLast4.replace(/[^0-9]/g, '');

    if (!cleanName) {
      setFormNotice('참석자(대표) 성함을 입력해 주세요.');
      return;
    }
    if (cleanPhone.length !== 4) {
      setFormNotice('중복 방지 및 추후 수정을 위해 연락처 뒷 4자리를 정확히 입력해 주세요.');
      return;
    }

    setFormNotice('');
    setLoading(true);
    try {
      const docKey = `${surveyId}_${cleanName}_${cleanPhone}`;
      const existingSnap = await getDoc(doc(db, 'hr_survey_responses', docKey));

      if (existingSnap.exists()) {
        const data = existingSnap.data();
        if (Array.isArray(data.attendees) && data.attendees.length > 0) {
          setAttendees(data.attendees);
        } else {
          const first = createEmptyAttendee('본인');
          first.name = cleanName;
          setAttendees([first]);
        }
        setCommonMemo(data.commonMemo || '');
        setIsEditLoaded(true);
      } else {
        const first = createEmptyAttendee('본인');
        first.name = cleanName;
        setAttendees([first]);
        setIsEditLoaded(false);
      }
      setPhoneLast4(cleanPhone);
      setIsVerified(true);
    } catch (err) {
      console.error(err);
      setFormNotice('확인 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  };

  // 동반 가족/참석자 카드 추가
  const handleAddCompanion = () => {
    setAttendees((prev) => [...prev, createEmptyAttendee('배우자')]);
  };

  // 동반인 카드 삭제
  const handleRemoveCompanion = (targetId) => {
    setAttendees((prev) => prev.filter((a) => a.id !== targetId));
  };

  // 참석자 기본정보 변경
  const updateAttendeeField = (attId, field, value) => {
    setAttendees((prev) =>
      prev.map((a) => (a.id === attId ? { ...a, [field]: value } : a))
    );
  };

  // 문항 답변 업데이트 (SINGLE | MULTI | TEXT)
  const updateAnswer = (attId, qId, qType, value) => {
    setAttendees((prev) =>
      prev.map((a) => {
        if (a.id !== attId) return a;
        const prevAns = a.answers || {};
        if (qType === 'MULTI') {
          const currentArr = Array.isArray(prevAns[qId]) ? prevAns[qId] : [];
          const nextArr = currentArr.includes(value)
            ? currentArr.filter((v) => v !== value)
            : [...currentArr, value];
          return { ...a, answers: { ...prevAns, [qId]: nextArr } };
        }
        return { ...a, answers: { ...prevAns, [qId]: value } };
      })
    );
  };

  // 설문 최종 제출 (고유 키 덮어쓰기로 중복 원천 차단)
  const handleSubmitSurvey = async (e) => {
    e.preventDefault();
    if (!survey || survey.status === 'CLOSED') return;

    // 필수값 검증
    for (let i = 0; i < attendees.length; i++) {
      const att = attendees[i];
      const titleLabel = i === 0 ? '본인' : `동반 참석자 ${i}`;
      if (!att.name.trim()) {
        setFormNotice(`${titleLabel}의 성함을 입력해 주세요.`);
        return;
      }
      for (const q of survey.questions || []) {
        if (!q.required) continue;
        const val = att.answers?.[q.id];
        const isEmpty =
          val === undefined ||
          val === null ||
          (typeof val === 'string' && !val.trim()) ||
          (Array.isArray(val) && val.length === 0);
        if (isEmpty) {
          setFormNotice(`[${att.name}] 님의 '${q.title}' 항목을 선택(입력)해 주세요.`);
          return;
        }
      }
    }

    setFormNotice('');
    setSubmitting(true);
    try {
      const cleanName = repName.trim();
      const docKey = `${surveyId}_${cleanName}_${phoneLast4}`;
      const existingRef = doc(db, 'hr_survey_responses', docKey);
      const existingSnap = await getDoc(existingRef);
      const prevSeats = existingSnap.exists() ? existingSnap.data().seatMap || {} : {};

      await setDoc(existingRef, {
        surveyId,
        repName: cleanName,
        phoneLast4,
        attendees: attendees.map((a, idx) => ({
          ...a,
          name: a.name.trim(),
          relation: idx === 0 ? '본인' : a.relation.trim() || '동반인',
        })),
        commonMemo: commonMemo.trim(),
        seatMap: prevSeats, // 마스터가 이미 배정해둔 좌석번호가 있으면 보존!
        updatedAt: serverTimestamp(),
        updatedAtClient: Date.now(),
      });

      setSubmittedDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setFormNotice('응답 저장 중 오류가 발생했습니다. 네트워크 상태를 확인해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-500">설문 양식을 불러오는 중입니다...</p>
        </div>
      </div>
    );
  }

  if (errorMsg || !survey) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-2xl p-8 shadow-sm border border-slate-200 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-base font-extrabold text-[#0B1E3B]">설문을 열 수 없습니다</h2>
          <p className="text-xs text-slate-500 leading-relaxed">{errorMsg}</p>
        </div>
      </div>
    );
  }

  const isClosed = survey.status === 'CLOSED';

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 py-6 sm:py-10 px-4">
      <div className="w-full max-w-xl mx-auto space-y-4">
        {/* 상단 심플 브랜드 & 설문 헤더 카드 */}
        <div className="bg-[#0B1E3B] text-white rounded-2xl p-5 sm:p-6 shadow-md space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold text-blue-200">
              <Sparkles className="w-3 h-3 text-blue-400" />
              {COMPANY_INFO?.koName || 'Ramos HR'} 공식 설문
            </span>
            {isClosed ? (
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/25 border border-rose-400/30 text-[11px] font-extrabold text-rose-200">
                마감됨
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-extrabold text-emerald-300">
                응답 진행 중
              </span>
            )}
          </div>

          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug pt-1">
            {survey.title}
          </h1>

          {survey.description && (
            <p className="text-xs sm:text-sm text-blue-100/85 leading-relaxed whitespace-pre-wrap">
              {survey.description}
            </p>
          )}
        </div>

        {/* 첨부된 안내/메뉴판 이미지가 있을 때만 깔끔하게 표시 */}
        {survey.imageUrl && (
          <div className="bg-white rounded-2xl p-3 border border-slate-200/80 shadow-xs">
            <div
              onClick={() => setZoomImageOpen(true)}
              className="relative rounded-xl overflow-hidden bg-slate-100 cursor-pointer group"
            >
              <img
                src={survey.imageUrl}
                alt="설문 안내 이미지"
                className="w-full max-h-80 object-contain mx-auto"
              />
              <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-[11px] font-bold flex items-center gap-1">
                <ZoomIn className="w-3.5 h-3.5" />
                <span>크게 보기</span>
              </div>
            </div>
          </div>
        )}

        {/* 마감된 설문 안내 */}
        {isClosed ? (
          <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-xs text-center space-y-2">
            <Lock className="w-8 h-8 text-slate-400 mx-auto mb-1" />
            <h3 className="text-base font-extrabold text-[#0B1E3B]">
              본 설문은 마감되었습니다.
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              참여해 주셔서 감사합니다. 변경이 필요하신 경우 담당자에게 문의해 주세요.
            </p>
          </div>
        ) : submittedDone ? (
          /* 제출 완료 화면 */
          <div className="bg-white rounded-2xl p-7 sm:p-8 border border-slate-200/80 shadow-xs text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B1E3B]">
                소중한 응답이 정상 접수되었습니다!
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                총 <strong className="text-blue-700">{attendees.length}분</strong>의 선택 내역이 저장되었습니다.
                마감 전까지는 언제든 같은 성함과 번호로 다시 접속해 수정하실 수 있습니다.
              </p>
            </div>

            {/* 제출 요약 미리보기 */}
            <div className="bg-slate-100 rounded-xl p-4 text-left space-y-2.5">
              {attendees.map((att, idx) => (
                <div
                  key={att.id}
                  className="bg-white rounded-xl p-3 border border-slate-200/90 text-xs space-y-1"
                >
                  <div className="font-extrabold text-[#0B1E3B]">
                    {idx === 0 ? `👤 ${att.name} (본인)` : `👥 ${att.name} (${att.relation || '동반인'})`}
                  </div>
                  {(survey.questions || []).map((q) => {
                    const ans = att.answers?.[q.id];
                    const displayAns = Array.isArray(ans) ? ans.join(', ') : ans || '-';
                    return (
                      <p key={q.id} className="text-slate-600">
                        · {q.title}: <strong className="text-slate-900">{displayAns}</strong>
                      </p>
                    );
                  })}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSubmittedDone(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>선택 내용 다시 수정하기</span>
            </button>
          </div>
        ) : !isVerified ? (
          /* STEP 1: 본인 확인 및 기존 응답 불러오기 (모바일 터치 최적화) */
          <form
            onSubmit={handleStartOrLoad}
            className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4"
          >
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B1E3B]">
                참석자 확인
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                성함과 휴대전화 뒷 4자리를 입력해 주세요. 이미 제출하신 경우 기존 내역을 불러와 수정하실 수 있습니다.
              </p>
            </div>

            {formNotice && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                {formNotice}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  성함 (직함 포함 가능) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="예: 홍길동 이사"
                  value={repName}
                  onChange={(e) => {
                    setRepName(e.target.value);
                    setFormNotice('');
                  }}
                  className="w-full px-3.5 py-3 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  휴대전화 뒷 4자리 *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  placeholder="예: 1234"
                  value={phoneLast4}
                  onChange={(e) => {
                    setPhoneLast4(e.target.value.replace(/[^0-9]/g, '').slice(0, 4));
                    setFormNotice('');
                  }}
                  className="w-full px-3.5 py-3 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-[#0B1E3B] hover:bg-blue-700 text-white text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              설문 시작 / 내 응답 불러오기
            </button>
          </form>
        ) : (
          /* STEP 2: 참석자별 설문 작성 폼 */
          <form onSubmit={handleSubmitSurvey} className="space-y-4">
            {isEditLoaded && (
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-800 flex items-center justify-between gap-2">
                <span>이전에 제출하신 응답 내역을 불러왔습니다. 수정 후 다시 저장하실 수 있습니다.</span>
              </div>
            )}

            {attendees.map((att, attIdx) => {
              const isMain = attIdx === 0;
              return (
                <div
                  key={att.id}
                  className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-5"
                >
                  {/* 참석자 구분 헤더 */}
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${
                          isMain ? 'bg-[#0B1E3B]' : 'bg-blue-600'
                        }`}
                      >
                        {isMain ? <User className="w-4 h-4" /> : <Users className="w-4 h-4" />}
                      </div>
                      <h3 className="text-sm font-extrabold text-[#0B1E3B]">
                        {isMain ? '본인 선택 항목' : `동반 참석자 ${attIdx} 선택 항목`}
                      </h3>
                    </div>

                    {!isMain && (
                      <button
                        type="button"
                        onClick={() => handleRemoveCompanion(att.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>삭제</span>
                      </button>
                    )}
                  </div>

                  {/* 참석자 성함 및 관계 (좌석 매핑용) */}
                  <div className={`grid gap-3 ${isMain ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
                    <div className={isMain ? '' : 'sm:col-span-2'}>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        {isMain ? '참석자 본인 성함 *' : '동반 참석자 성함 (좌석 안내용) *'}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder={isMain ? '예: 홍길동 이사' : '예: 김영희 (또는 홍길동 배우자)'}
                        value={att.name}
                        onChange={(e) => updateAttendeeField(att.id, 'name', e.target.value)}
                        className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    {!isMain && (
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          관계 구분
                        </label>
                        <input
                          type="text"
                          placeholder="예: 배우자, 자녀"
                          value={att.relation}
                          onChange={(e) => updateAttendeeField(att.id, 'relation', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    )}
                  </div>

                  {/* 설문 문항 렌더링 */}
                  <div className="space-y-5 pt-1">
                    {(survey.questions || []).map((q, qIdx) => {
                      const currentVal = att.answers?.[q.id];
                      return (
                        <div key={q.id} className="space-y-2">
                          <label className="block text-sm font-extrabold text-[#0B1E3B] leading-snug">
                            <span className="text-blue-600 mr-1">Q{qIdx + 1}.</span>
                            {q.title}
                            {q.required && <span className="text-rose-500 ml-1">*</span>}
                            {q.type === 'MULTI' && (
                              <span className="text-[11px] font-semibold text-slate-400 ml-1.5">
                                (복수 선택 가능)
                              </span>
                            )}
                          </label>

                          {q.type === 'TEXT' ? (
                            <input
                              type="text"
                              placeholder="답변을 입력해 주세요"
                              value={currentVal || ''}
                              onChange={(e) =>
                                updateAnswer(att.id, q.id, 'TEXT', e.target.value)
                              }
                              className="w-full px-3.5 py-3 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
                            />
                          ) : (
                            <div className="grid grid-cols-1 gap-2">
                              {(q.options || []).map((opt) => {
                                const isSelected =
                                  q.type === 'MULTI'
                                    ? Array.isArray(currentVal) && currentVal.includes(opt)
                                    : currentVal === opt;

                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => updateAnswer(att.id, q.id, q.type, opt)}
                                    className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-left text-sm flex items-center justify-between gap-3 transition cursor-pointer ${
                                      isSelected
                                        ? 'bg-blue-50/90 border-blue-600 text-[#0B1E3B] font-extrabold ring-2 ring-blue-600/15'
                                        : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700 font-semibold hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className="leading-snug">{opt}</span>
                                    <span
                                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition ${
                                        isSelected
                                          ? 'bg-blue-600 border-blue-600 text-white'
                                          : 'border-slate-300 bg-white'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* 동반 가족 추가 허용 설문일 때만 노출되는 추가 버튼 */}
            {survey.allowCompanions && (
              <button
                type="button"
                onClick={handleAddCompanion}
                className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-blue-50 border-2 border-dashed border-blue-300 hover:border-blue-500 text-blue-700 text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                <span>동반 가족 / 참석자 추가하기 (개별 메뉴 선택)</span>
              </button>
            )}

            {/* 공통 요청사항 (알레르기 등) */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-2">
              <label className="block text-xs font-extrabold text-slate-700">
                기타 전달 메모 (식이 알레르기 · 특이사항 등 선택 입력)
              </label>
              <input
                type="text"
                placeholder="예: 갑각류 알레르기가 있습니다 / 아기 의자 1개 부탁드립니다."
                value={commonMemo}
                onChange={(e) => setCommonMemo(e.target.value)}
                className="w-full px-3.5 py-3 text-base sm:text-sm bg-slate-50 border border-slate-300 rounded-xl font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>

            {formNotice && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-extrabold text-rose-700">
                {formNotice}
              </div>
            )}

            {/* 최종 제출 버튼 */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-sm sm:text-base font-extrabold shadow-md transition cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? '저장 중...'
                : isEditLoaded
                ? `수정된 응답 저장하기 (총 ${attendees.length}명)`
                : `설문 응답 제출하기 (총 ${attendees.length}명)`}
            </button>
          </form>
        )}
      </div>

      {/* 안내 이미지 원본 확대 라이트박스 */}
      {zoomImageOpen && survey.imageUrl && (
        <div
          onClick={() => setZoomImageOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setZoomImageOpen(false)}
            className="fixed top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={survey.imageUrl}
            alt="확대 이미지"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
