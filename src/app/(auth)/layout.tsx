import { FC, ReactNode } from 'react';

const AuthLayout: FC<{ children: ReactNode }> = ({ children }) => <main id="main-content">{children}</main>;

export default AuthLayout;
