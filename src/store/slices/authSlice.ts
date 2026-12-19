import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export interface User {
  _id: string;
  name: string;
  email: string;
  role: string;
  permissions?: string[];
  grants?: string[];
  scopes?: Record<string, string>;
  teamIds?: string[];
  roleId?: string | null;
  accessVersion?: number;
  token?: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  rememberMe: boolean;
}

const getInitialState = (): AuthState => {
  try {
    const storage = sessionStorage.getItem('crm_token') ? sessionStorage : localStorage;
    const token = storage.getItem('crm_token');
    const serializedUser = storage.getItem('crm_user');
    if (serializedUser && token) {
      const user = JSON.parse(serializedUser);
      return {
        user,
        token: token || user.token || null,
        isAuthenticated: true,
        loading: false,
        rememberMe: storage === localStorage,
      };
    }
  } catch (error) {
    console.error('Error loading auth state from localStorage:', error);
  }
  return {
    user: null,
    token: null,
    isAuthenticated: false,
    loading: false,
    rememberMe: false,
  };
};

const initialState: AuthState = getInitialState();

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action: PayloadAction<User & { rememberMe?: boolean }>) => {
      const { rememberMe, ...user } = action.payload;
      if (rememberMe !== undefined) state.rememberMe = rememberMe;
      const storage = state.rememberMe ? localStorage : sessionStorage;
      const other = state.rememberMe ? sessionStorage : localStorage;
      other.removeItem('crm_token');
      other.removeItem('crm_user');
      state.user = user;
      if (action.payload.token) {
        state.token = action.payload.token;
        storage.setItem('crm_token', action.payload.token);
      }
      state.isAuthenticated = true;
      state.loading = false;
      storage.setItem('crm_user', JSON.stringify(user));
    },
    logoutUser: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.loading = false;
      state.rememberMe = false;
      localStorage.removeItem('crm_user');
      localStorage.removeItem('crm_token');
      sessionStorage.removeItem('crm_token');
      sessionStorage.removeItem('crm_user');
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.loading = action.payload;
    }
  },
});

export const { setCredentials, logoutUser, setLoading } = authSlice.actions;
export default authSlice.reducer;
