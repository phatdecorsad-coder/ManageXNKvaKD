import './globals.css';
import './workspace.css';
import ActionFeedback from './action-feedback';
import type { ReactNode } from 'react';
export const metadata = {title:'PHAT DECORS | Quản trị doanh nghiệp',description:'Quản lý xuất nhập khẩu và kinh doanh'};
export default function Layout({children}:{children:ReactNode}) {return <html lang="vi"><body>{children}<ActionFeedback/></body></html>}
