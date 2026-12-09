// src/components/Sidebar.jsx
import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  Megaphone,
  FileSpreadsheet,
  CalendarCheck2,
  ClipboardCheck,
  Users,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  X,
} from 'lucide-react';
import { ROLES } from '../constants';

export default function Sidebar({
  user,
  activeMenu,
  setActiveMenu,
  isCollapsed,
  setIsCollapsed,
  isMobileOpen = false,
  setIsMobileOpen = () => {},
  pendingCount,
  pendingUserCount,
  unreadNoticeCount = 0,
  pendingAttendanceCount = 0,
  onLogout,
}) {
  const isMaster = user.role === ROLES.MASTER;
  // 모바일 드로어가 열려 있을 때는 아이콘 전용 폴딩 모드를 해제해 전체 메뉴명 표시
  const collapsed = isMobileOpen ? false : isCollapsed;

  const handleSelectMenu = (menuId) => {
    setActiveMenu(menuId);
    setIsMobileOpen(false);
  };

  // 문서 메뉴 아코디언 상태
  const isReqSectionActive =
    activeMenu === 'req-active' || activeMenu === 'req-history';
  const [isReqMenuOpen, setIsReqMenuOpen] = useState(isReqSectionActive);

  // 회원 관리 아코디언 상태
  const isUserSectionActive =
    activeMenu === 'user-approval' || activeMenu === 'user-list';
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(isUserSectionActive);

  useEffect(() => {
    if (isReqSectionActive) setIsReqMenuOpen(true);
  }, [isReqSectionActive]);

  useEffect(() => {
    if (isUserSectionActive) setIsUserMenuOpen(true);
  }, [isUserSectionActive]);

  // '문서 접수 · 발급' 상위 메뉴 클릭 시: 접혀 있으면 폴딩 해제 + 하위 메뉴 오픈
  const handleReqGroupClick = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setIsReqMenuOpen(true);
      if (!isReqSectionActive) {
        setActiveMenu('req-active');
      }
      return;
    }
    setIsReqMenuOpen((prev) => !prev);
  };

  // '근태 관리' 아코디언 상태 및 클릭 핸들러
  const isAttSectionActive =
    activeMenu === 'att-upload' || activeMenu === 'att-history';
  const [isAttMenuOpen, setIsAttMenuOpen] = useState(isAttSectionActive);

  useEffect(() => {
    if (isAttSectionActive) setIsAttMenuOpen(true);
  }, [isAttSectionActive]);

  const handleAttGroupClick = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setIsAttMenuOpen(true);
      if (!isAttSectionActive) {
        setActiveMenu('att-upload');
      }
      return;
    }
    setIsAttMenuOpen((prev) => !prev);
  };

  // '회원 관리' 상위 메뉴 클릭 시: 접혀 있으면 폴딩 해제 + 하위 메뉴 오픈
  const handleUserGroupClick = () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setIsUserMenuOpen(true);
      if (!isUserSectionActive) {
        setActiveMenu('user-approval');
      }
      return;
    }
    setIsUserMenuOpen((prev) => !prev);
  };

  const menuItems = [
    {
      id: 'dashboard',
      label: '대시보드',
      icon: LayoutDashboard,
      show: true,
    },
    {
      id: 'scheduler',
      label: '통합 스케줄러',
      icon: CalendarDays,
      show: true,
    },
    {
      id: 'notices',
      label: '공지사항',
      icon: Megaphone,
      badge: unreadNoticeCount > 0 ? unreadNoticeCount : null,
      show: true,
    },
  ];

  return (
    <>
      {/* 모바일 전용 배경 딤(Backdrop) 오버레이 */}
      <div
        onClick={() => setIsMobileOpen(false)}
        className={`fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
          isMobileOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 lg:relative lg:z-30 h-full overflow-hidden rounded-r-2xl bg-[#0B1E3B] text-white flex flex-col justify-between border-r border-white/10 shadow-[8px_0_26px_-4px_rgba(11,30,59,0.32)] transition-all duration-300 shrink-0 select-none ${
          isMobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-20' : 'lg:w-60'}`}
      >
        {/* 상단 로고 & 폴딩/모바일 닫기 버튼 */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="h-16 lg:h-20 shrink-0 px-3 flex items-center justify-between border-b border-white/10 overflow-hidden">
            {!collapsed && (
              <div className="flex-1 h-full flex items-center justify-center overflow-hidden pr-1">
                <img
                  src="/hr-logo.png"
                  alt="HR Base"
                  onError={(e) => (e.currentTarget.style.display = 'none')}
                  className="w-44 lg:w-48 max-w-none h-auto object-contain scale-115 lg:scale-125 pointer-events-none select-none"
                />
              </div>
            )}

            {/* PC 전용 폴딩 버튼 */}
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              title={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
              className={`hidden lg:inline-flex relative z-10 shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/15 text-blue-200 hover:text-white transition cursor-pointer ${
                collapsed ? 'mx-auto' : ''
              }`}
            >
              {collapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>

            {/* 모바일 전용 드로어 닫기 버튼 */}
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              title="메뉴 닫기"
              className="lg:hidden relative z-10 shrink-0 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-blue-100 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

      {/* 접속자 프로필 요약 카드 */}
        <div className="p-3.5 border-b border-white/10">
          <div
            className={`rounded-xl bg-[#071429] border border-blue-800/50 px-3 py-2.5 flex items-center ${
              isCollapsed ? 'justify-center' : 'gap-2.5'
            }`}
          >
            <span
              className={`shrink-0 inline-block text-[10px] font-extrabold px-2 py-1 rounded-lg tracking-wide ${
                isMaster
                  ? 'bg-blue-600 text-white'
                  : 'bg-white/15 text-blue-200'
              }`}
            >
              {isCollapsed ? (isMaster ? 'M' : 'B') : user.role}
            </span>
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white truncate leading-tight">
                  {user.name}
                </p>
                <p className="text-[11px] text-blue-300/70 truncate leading-tight mt-0.5">
                  {user.branch}
                </p>
              </div>
            )}
          </div>
        </div>

{/* 네비게이션 메뉴 리스트 */}
           <nav className="custom-scrollbar flex-1 overflow-y-auto p-3 space-y-1.5">
          {menuItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeMenu === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveMenu(item.id)}
                  title={isCollapsed ? item.label : ''}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-950/50'
                      : 'text-blue-100/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                 <div
                    className={`flex items-center gap-3 ${
                      isCollapsed ? 'mx-auto relative' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!isCollapsed && <span>{item.label}</span>}
                    {isCollapsed && item.badge && (
                      <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                    )}
                  </div>

                  {!isCollapsed && item.badge && (
                    <span
                      className={`px-2 py-0.5 text-[10px] font-extrabold rounded-full ${
                        isActive
                          ? 'bg-white text-blue-700'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

          {/* 공통: 문서 접수 · 발급 (클릭 시 폴딩 해제 + 하위 2개 메뉴 펼침) */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={handleReqGroupClick}
              title={isCollapsed ? (isMaster ? '문서 접수 · 발급' : '문서 신청 · 수령') : ''}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                isReqSectionActive && isCollapsed
                  ? 'bg-blue-600 text-white shadow-md'
                  : isReqSectionActive
                  ? 'bg-white/10 text-white'
                  : 'text-blue-100/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div
                className={`flex items-center gap-3 ${
                  isCollapsed ? 'mx-auto relative' : ''
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                {!isCollapsed && (
                  <span>{isMaster ? '문서 접수 · 발급' : '문서 신청 · 수령'}</span>
                )}
                {isCollapsed && pendingCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-blue-400" />
                )}
              </div>

              {!isCollapsed && (
                <div className="flex items-center gap-1.5">
                  {pendingCount > 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-blue-500 text-white">
                      {pendingCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-blue-300/80 transition-transform duration-200 ${
                      isReqMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              )}
            </button>

            {/* 펼쳐진 상태에서만 노출되는 문서 하위 메뉴 2종 */}
            {!isCollapsed && isReqMenuOpen && (
              <div className="mt-1 ml-4 pl-3 border-l border-blue-800/70 space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveMenu('req-active')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    activeMenu === 'req-active'
                      ? 'bg-blue-600 text-white font-bold shadow-sm'
                      : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>{isMaster ? '문서 접수 및 발급' : '문서 신청 및 진행'}</span>
                  {pendingCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded-full ${
                        activeMenu === 'req-active'
                          ? 'bg-white text-blue-700'
                          : 'bg-blue-500 text-white'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu('req-history')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    activeMenu === 'req-history'
                      ? 'bg-blue-600 text-white font-bold shadow-sm'
                      : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>발급 내역</span>
                </button>
              </div>
            )}
          </div>
          {/* 공통: 근태 관리 (클릭 시 폴딩 해제 + 근태 등록하기 / 보고 완료 내역 펼침) */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={handleAttGroupClick}
              title={isCollapsed ? '근태 관리' : ''}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                isAttSectionActive && isCollapsed
                  ? 'bg-blue-600 text-white shadow-md'
                  : isAttSectionActive
                  ? 'bg-white/10 text-white'
                  : 'text-blue-100/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div
                className={`flex items-center gap-3 ${
                  isCollapsed ? 'mx-auto relative' : ''
                }`}
              >
                <CalendarCheck2 className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span>근태 관리</span>}
                {isCollapsed && pendingAttendanceCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-emerald-400" />
                )}
              </div>

              {!isCollapsed && (
                <div className="flex items-center gap-1.5">
                  {pendingAttendanceCount > 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-emerald-500 text-slate-950">
                      {pendingAttendanceCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-blue-300/80 transition-transform duration-200 ${
                      isAttMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              )}
            </button>

            {!isCollapsed && isAttMenuOpen && (
              <div className="mt-1 ml-4 pl-3 border-l border-blue-800/70 space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveMenu('att-upload')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    activeMenu === 'att-upload'
                      ? 'bg-blue-600 text-white font-bold shadow-sm'
                      : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>{isMaster ? '근태 보고 접수 · 확인' : '근태 등록하기'}</span>
                  {pendingAttendanceCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded-full ${
                        activeMenu === 'att-upload'
                          ? 'bg-white text-blue-700'
                          : 'bg-emerald-500 text-slate-950'
                      }`}
                    >
                      {pendingAttendanceCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu('att-history')}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    activeMenu === 'att-history'
                      ? 'bg-blue-600 text-white font-bold shadow-sm'
                      : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>보고 완료 내역</span>
                </button>
              </div>
            )}
          </div>
          {/* MASTER 전용: 외부 링크형 설문 관리 */}
          {isMaster && (
            <button
              type="button"
              onClick={() => setActiveMenu('surveys')}
              title={isCollapsed ? '설문 관리' : ''}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeMenu === 'surveys'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'text-blue-100/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className={`flex items-center gap-3 ${isCollapsed ? 'mx-auto' : ''}`}>
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span>설문 관리</span>}
              </div>
            </button>
          )}

          {/* MASTER 전용: 회원 관리 (클릭 시 폴딩 해제 + 하위 2개 메뉴 펼침) */}
          {isMaster && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={handleUserGroupClick}
                title={isCollapsed ? '회원 관리' : ''}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isUserSectionActive && isCollapsed
                    ? 'bg-blue-600 text-white shadow-md'
                    : isUserSectionActive
                    ? 'bg-white/10 text-white'
                    : 'text-blue-100/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div
                  className={`flex items-center gap-3 ${
                    isCollapsed ? 'mx-auto relative' : ''
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span>회원 관리</span>}
                  {isCollapsed && pendingUserCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </div>

                {!isCollapsed && (
                  <div className="flex items-center gap-1.5">
                    {pendingUserCount > 0 && (
                      <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-amber-500 text-slate-950">
                        {pendingUserCount}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-blue-300/80 transition-transform duration-200 ${
                        isUserMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                )}
              </button>

              {/* 펼쳐진 상태에서만 노출되는 하위 메뉴 2종 */}
              {!isCollapsed && isUserMenuOpen && (
                <div className="mt-1 ml-4 pl-3 border-l border-blue-800/70 space-y-1">
                  <button
                    type="button"
                    onClick={() => setActiveMenu('user-approval')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      activeMenu === 'user-approval'
                        ? 'bg-blue-600 text-white font-bold shadow-sm'
                        : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>가입 승인 관리</span>
                    {pendingUserCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded-full ${
                          activeMenu === 'user-approval'
                            ? 'bg-white text-blue-700'
                            : 'bg-amber-500/90 text-slate-950'
                        }`}
                      >
                        {pendingUserCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveMenu('user-list')}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      activeMenu === 'user-list'
                        ? 'bg-blue-600 text-white font-bold shadow-sm'
                        : 'text-blue-200/70 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>가입 회원 정보</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* 하단 로그아웃 버튼 */}
      <div className="shrink-0 p-3 border-t border-white/10">
        <button
          type="button"
          onClick={onLogout}
          title={isCollapsed ? '로그아웃' : ''}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-blue-200/80 hover:bg-rose-500/20 hover:text-rose-200 transition cursor-pointer ${
            isCollapsed ? 'justify-center' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!isCollapsed && <span>로그아웃</span>}
        </button>
      </div>
     </aside>
    </>
  );
}
