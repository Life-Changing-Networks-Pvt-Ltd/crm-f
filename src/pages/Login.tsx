import { useState } from 'react';

import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion } from 'framer-motion';
import { useNavigate } from '@tanstack/react-router';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../store/slices/authSlice';
import api from '../services/api';
import { useForm as useReactHookForm } from 'react-hook-form';
import Swal from 'sweetalert2';

import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Eye, EyeOff } from 'lucide-react';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().optional(),
  otp: z.string().optional(),
  rememberMe: z.boolean().default(false).optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const Login = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [method, setMethod] = useState<'email' | 'password' | 'otp'>('email');
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const form = useReactHookForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      otp: '',
      rememberMe: false,
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    setIsLoading(true);
    try {
      if (method === 'email') {
        const response = await api.post('/auth/start-login', { email: data.email });
        setMethod(response.data.data.method);
        return;
      }
      if (method === 'password' && (!data.password || data.password.length < 6)) {
        form.setError('password', { message: 'Enter your password' });
        return;
      }
      if (method === 'otp' && !/^\d{6}$/.test(data.otp || '')) {
        form.setError('otp', { message: 'Enter the 6-digit OTP' });
        return;
      }
      const response = await api.post('/auth/login', {
        email: data.email,
        ...(method === 'password' ? { password: data.password } : { otp: data.otp }),
        rememberMe: data.rememberMe,
      });

      if (response.data.success) {
        dispatch(setCredentials({ ...response.data.data, rememberMe: Boolean(data.rememberMe) }));
        Swal.fire({
          icon: 'success',
          title: 'Welcome back!',
          text: 'You have successfully logged in.',
          confirmButtonColor: '#b45309', // matching light brown primary color
        });
        navigate({ to: '/' });
      }
    } catch (error: any) {
      Swal.fire({
        icon: 'error',
        title: 'Login Failed',
        text: error.response?.data?.message || 'Invalid credentials or server error',
        confirmButtonColor: '#b45309',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const resendOtp = async () => {
    setIsLoading(true);
    try {
      await api.post('/auth/start-login', { email: form.getValues('email') });
      form.setValue('otp', '');
      Swal.fire({ icon: 'success', title: 'OTP sent', text: 'Check your email for the new code.' });
    } catch (error: any) {
      Swal.fire({ icon: 'error', title: 'Unable to resend OTP', text: error.response?.data?.message || 'Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex w-full bg-primary/5">
      {/* Left Side - Branding (Hidden on mobile) */}
      <div className="hidden lg:flex w-1/2 flex-col justify-center items-center p-12 relative overflow-hidden">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          className="z-10 max-w-md"
        >
          <div className="mb-10">
            <h1 className="text-3xl font-bold text-foreground tracking-tight">
              Online Promotion House
            </h1>
            <p className="mt-2 text-sm font-medium text-muted-foreground tracking-wide">
              Brand under Life Changing Networks Pvt Ltd
            </p>
          </div>
          <h2 className="text-4xl font-bold text-foreground mb-6 leading-tight">
            Manage your customer relationships like a pro.
          </h2>
          <p className="text-lg text-muted-foreground mb-8">
            The all-in-one platform to streamline your sales, marketing, and support.
          </p>
          <ul className="space-y-4">
            {[
              'Automated Lead Scoring',
              'Advanced Analytics Dashboard',
              'Seamless Integrations',
            ].map((feature, idx) => (
              <motion.li
                key={idx}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 + idx * 0.1 }}
                className="flex items-center gap-3 text-muted-foreground"
              >
                <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
                  <div className="w-2 h-2 rounded-full bg-primary" />
                </div>
                {feature}
              </motion.li>
            ))}
          </ul>
        </motion.div>
      </div>

      {/* Right Side - Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          <Card className="border-none shadow-none lg:shadow-xl lg:border bg-white dark:bg-card transition-all duration-300">
            <CardHeader className="space-y-1 pb-8">
              <div className="lg:hidden mb-6">
                <h1 className="text-2xl font-bold text-foreground tracking-tight">
                  Online Promotion House
                </h1>
                <p className="mt-1.5 text-xs font-medium text-muted-foreground tracking-wide">
                  Brand under Life Changing Networks Pvt Ltd
                </p>
              </div>
              <CardTitle className="text-3xl font-bold tracking-tight">Welcome back</CardTitle>
              <CardDescription className="text-base">
                {method === 'email' ? 'Enter your email to access your account.' : method === 'password' ? 'Enter your password to sign in.' : 'Enter the 6-digit OTP sent to your email. It is valid for 10 minutes.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input type="email" autoComplete="email" placeholder="Enter your email" {...field} readOnly={method !== 'email'} className="h-12 bg-background/50" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  {method !== 'email' && <button type="button" disabled={isLoading} className="text-sm text-primary" onClick={() => { setMethod('email'); form.setValue('password', ''); form.setValue('otp', ''); form.clearErrors(); }}>Change email</button>}
                  {method === 'password' && <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Password</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? 'text' : 'password'}
                              placeholder="••••••••"
                              {...field}
                              className="h-12 pr-10 bg-background/50"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                            >
                              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />}
                  {method === 'otp' && <FormField control={form.control} name="otp" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Enter your OTP</FormLabel>
                      <FormControl><Input {...field} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit OTP" className="h-12" onChange={(event) => field.onChange(event.target.value.replace(/\D/g, '').slice(0, 6))} /></FormControl>
                      <FormMessage />
                      <button type="button" disabled={isLoading} onClick={resendOtp} className="text-sm text-primary hover:underline">Resend OTP</button>
                    </FormItem>
                  )} />}

                  {method !== 'email' && <div className="flex items-center justify-between">
                    <FormField
                      control={form.control}
                      name="rememberMe"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                          <FormLabel className="font-normal text-sm text-muted-foreground cursor-pointer">
                            Remember me
                          </FormLabel>
                        </FormItem>
                      )}
                    />
                  </div>}

                  <Button type="submit" className="w-full h-12 text-base font-medium" disabled={isLoading}>
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      method === 'email' ? 'Continue' : 'Sign in'
                    )}
                  </Button>
                </form>
              </Form>
            </CardContent>
           
          </Card>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
