import React from 'react';

const P = {
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  students: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v3h16v-3c0-3.3-4.7-5-8-5z',
  teachers: 'M4 4h16v3H4V4zm2 5h12v11H6V9zm3 2v2h6v-2H9zm0 4v2h6v-2H9z',
  classes: 'M4 5h7v7H4V5zm9 0h7v7h-7V5zM4 14h7v5H4v-5zm9 0h7v5h-7v-5z',
  exams: 'M6 3h9l4 4v14H6V3zm8 1.5V8h3.5L14 4.5zM9 12h6v1.6H9V12zm0 3.4h6V17H9v-1.6z',
  results: 'M5 20V4h2v16H5zm6-6V4h2v10h-2zm6 4V9h2v9h-2z',
  attendance: 'M7 2v2H4v18h16V4h-3V2h-2v2H9V2H7zm10 8v10H7V10h10zm-6.2 7.2 4.6-4.6-1.2-1.2-3.4 3.4-1.6-1.6-1.2 1.2 2.8 2.8z',
  assignments: 'M5 3h14v18H5V3zm3 4v2h8V7H8zm0 4v2h8v-2H8zm0 4v2h5v-2H8z',
  announcements: 'M4 9v6h3l6 4V5l-6 4H4zm12-1v8a3 3 0 0 0 0-8z',
  reports: 'M4 19h16v2H4v-2zM6 15h3v-4H6v4zm5 0h3V5h-3v10zm5 0h3V8h-3v7z',
  logs: 'M6 2h9l4 4v16H6V2zm2 7h8v2H8V9zm0 4h8v2H8v-2zm0 4h5v2H8v-2z',
  profile: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4 0-8 2-8 5v3h16v-3c0-3-4-5-8-5z',
  logout: 'M10 4H5v16h5v-2H7V6h3V4zm5 3-1.4 1.4L15.2 11H9v2h6.2l-1.6 1.6L15 16l5-4.5L15 7z',
  menu: 'M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6 6.4 5z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5z',
  search: 'M10 4a6 6 0 1 0 3.5 10.9l4.3 4.3 1.4-1.4-4.3-4.3A6 6 0 0 0 10 4zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  edit: 'M4 20h4l10-10-4-4L4 16v4zm12.7-17.3 1.6 1.6-1.4 1.4-1.6-1.6 1.4-1.4z',
  trash: 'M7 4V2h10v2h4v2h-2l-1 14H6L5 6H3V4h4zm2 4 1 10h2V8H9zm4 0v10h2l1-10h-3z',
  key: 'M14 4a6 6 0 0 0-5.6 8.2L3 17.6V21h3.4l1.2-1.2V18h1.8l1.4-1.4v-1.8l1.6-1.6A6 6 0 1 0 14 4zm2 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  transfer: 'M4 7h12l-3-3 1.4-1.4L20 8l-5.6 5.4L13 12l3-3H4V7zm16 10H8l3 3-1.4 1.4L4 16l5.6-5.4L11 12l-3 3h12v2z',
  check: 'M9.5 16.5 5 12l1.4-1.4 3.1 3.1L17.6 5.6 19 7l-9.5 9.5z',
  bell: 'M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11a6 6 0 0 0-5-5.9V4a1 1 0 0 0-2 0v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1l-2-2z',
  chart: 'M4 20h16v-2H4v2zM6 17h3V9H6v8zm5 0h3V5h-3v12zm5 0h3v-6h-3v6z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.6l4 2-0.8 1.6-5.2-2.6V7h2z',
  book: 'M5 4h6a3 3 0 0 1 3 3v13a3 3 0 0 0-3-2H5V4zm14 0h-2v14h-4a3 3 0 0 0-2 2 3 3 0 0 0 3-2h5V4z',
  lock: 'M17 10V8a5 5 0 0 0-10 0v2H5v11h14V10h-2zM9 8a3 3 0 0 1 6 0v2H9V8zm3 5a1.5 1.5 0 0 1 1 2.6V17h-2v-1.4A1.5 1.5 0 0 1 12 13z',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v2h-2V7zm0 4h2v6h-2v-6z',
  arrow: 'M13 5l-1.4 1.4L16.2 11H4v2h12.2l-4.6 4.6L13 19l7-7-7-7z',
  users: 'M8 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0 2c-3 0-6 1.5-6 4v2h12v-2c0-2.5-3-4-6-4zm9-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm.5 2c-.6 0-1.3.1-1.9.3 1.4.9 2.4 2.1 2.4 3.7v2H21v-2c0-2.2-1.7-4-3.5-4z',
};

export default function Icon({ name, size = 20, className = '' }) {
  const d = P[name] || P.info;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} focusable="false">
      <path d={d} />
    </svg>
  );
}
