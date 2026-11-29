// src/components/Sidebar.jsx
import React from 'react';
import {
  LayoutDashboard,
  FileSpreadsheet,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
} from 'lucide-react';
import { ROLES } from '../constants';

export default function Sidebar({
  user,
  activeMenu,
  setActiveMenu,
  isCollapsed,
  setIsCollapsed,
  pendingCount,
  pendingUserCount,
  onLogout,
}) {
  const isMaster = user.role === ROLES.MASTER;

  const menuItems = [
    {
      id: 'dashboard',
      label: '대시보드',
      icon: LayoutDashboard,
      show: true,
    },
    {
      id: 'requests',
      label: isMaster ? '문서 접수 · 발급' : '문서 신청 · 수령',
      icon: FileSpreadsheet,
      badge: pendingCount > 0 ? pendingCount : null,
      show: true,
    },
    {
      id: 'users',
      label: '계정 승인 관리',
      icon: UserCheck,
      badge: pendingUserCount > 0 ? pendingUserCount : null,
      show: isMaster, // MASTER에게만 노출
    },
  ];

  return (
    <aside
      className={`bg-[#0B1E3B] text-white flex flex-col justify-between border-r border-blue-900/60 transition-all duration-300 shrink-0 select-none ${
        isCollapsed ? 'w-20' : 'w-60'
      }`}
    >
    {/* 상단 로고 & 폴딩 토글 버튼 */}
      <div>
        <div className="h-20 px-3 flex items-center justify-between border-b border-white/10 overflow-hidden">
          {!isCollapsed && (
            <div className="flex-1 h-full flex items-center justify-center overflow-hidden pr-1">
              <img
                src="/hr-logo.png"
                alt="HR Base"
                onError={(e) => (e.currentTarget.style.display = 'none')}
                className="w-48 max-w-none h-auto object-contain scale-125 pointer-events-none select-none"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            title={isCollapsed ? '메뉴 펼치기' : '메뉴 접기'}
            className={`relative z-10 shrink-0 p-2 rounded-xl bg-white/5 hover:bg-white/15 text-blue-200 hover:text-white transition cursor-pointer ${
              isCollapsed ? 'mx-auto' : ''
            }`}
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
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
        <nav className="p-3 space-y-1.5">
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
                      isCollapsed ? 'mx-auto' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!isCollapsed && <span>{item.label}</span>}
                  </div>

                  {!isCollapsed && item.badge && (
                    <span
                      className={`px-2 py-0.5 text-[10px] font-extrabold rounded-full ${
                        isActive
                          ? 'bg-white text-blue-700'
                          : 'bg-blue-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>
      </div>

      {/* 하단 로그아웃 버튼 */}
      <div className="p-3 border-t border-white/10">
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
  );
}
