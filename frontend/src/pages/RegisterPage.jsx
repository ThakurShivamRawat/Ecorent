import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { register } from '../api/authService';
import toast from 'react-hot-toast';

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    phoneNumber: '',
    userPassword: '',
    userFullName: '',
    userDob: '',
    userCity: '',
    userState: '',
    userPincode: '', // <-- ADDED: Send to backend
  });

  const [pincode, setPincode] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchingLoc, setFetchingLoc] = useState(false);

  const handleChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const handlePincodeChange = async (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPincode(val);

    if (val.length === 6) {
      setFetchingLoc(true);
      try {
        const response = await fetch(`https://api.postalpincode.in/pincode/${val}`);
        const data = await response.json();

        if (data[0].Status === "Success") {
          const postOffice = data[0].PostOffice[0];
          setForm(f => ({
            ...f,
            userCity: postOffice.District,
            userState: postOffice.State,
            userPincode: val // <-- ADDED: Save exact PIN to state
          }));
          toast.success(`Location detected: ${postOffice.District}, ${postOffice.State}`);
        } else {
          toast.error("Invalid PIN Code");
          setForm(f => ({ ...f, userCity: '', userState: '', userPincode: '' }));
        }
      } catch (err) {
        toast.error("Failed to fetch location data");
      } finally {
        setFetchingLoc(false);
      }
    } else {
      setForm(f => ({ ...f, userCity: '', userState: '', userPincode: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(form.phoneNumber)) {
      toast.error('Phone number must be a valid 10-digit Indian number.');
      return;
    }
    if (!form.userPincode) {
      toast.error('Please enter a valid PIN code to set your location.');
      return;
    }
    setLoading(true);
    try {
      await register(form);
      toast.success('Account created! Please login.');
      navigate('/login');
    } catch {
      // Errors handled by interceptor
    } finally {
      setLoading(false);
    }
  };

  const inputCls = 'w-full px-3.5 py-2.5 bg-gray-900/50 border border-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 transition-all';
  const labelCls = 'block text-sm font-medium text-gray-300 mb-1.5';

  return (
      <div className="page-wrapper flex items-center justify-center px-4">
        <div className="pt-12 pb-12 w-full flex items-center justify-center">
          <div className="w-full max-w-md">
            <div className="text-center mb-8">
            <span className="text-3xl font-extrabold text-[#00e5ff] tracking-wider drop-shadow-[0_0_8px_rgba(0,229,255,0.6)] select-none mb-4 block">
              EcoRent
            </span>
              <h1 className="text-2xl font-bold text-gray-100">Create your account</h1>
              <p className="text-sm text-gray-400 mt-1">Join thousands of EcoRent users</p>
            </div>

            <div className="bg-gray-800 border border-gray-700 rounded-2xl p-8 shadow-xl">
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className={labelCls}>Full Name</label>
                  <input type="text" name="userFullName" value={form.userFullName} onChange={handleChange}
                         placeholder="Priya Sharma" className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Phone Number</label>
                  <input type="tel" name="phoneNumber" value={form.phoneNumber} onChange={handleChange}
                         placeholder="10-digit mobile number" maxLength={10} className={inputCls} required />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>Date of Birth</label>
                    <input type="date" name="userDob" value={form.userDob} onChange={handleChange}
                           className={inputCls} required />
                  </div>
                  <div>
                    <label className={labelCls}>PIN Code</label>
                    <div className="relative">
                      <input type="text" value={pincode} onChange={handlePincodeChange}
                             placeholder="452010" maxLength={6} className={inputCls} required />
                      {fetchingLoc && (
                          <span className="absolute right-3 top-3 w-4 h-4 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>City (Auto-filled)</label>
                    <input
                        type="text"
                        value={form.userCity}
                        readOnly
                        placeholder="City"
                        className={`${inputCls} bg-gray-950/50 cursor-not-allowed border-dashed`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>State (Auto-filled)</label>
                    <input
                        type="text"
                        value={form.userState}
                        readOnly
                        placeholder="State"
                        className={`${inputCls} bg-gray-950/50 cursor-not-allowed border-dashed`}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Password</label>
                  <input type="password" name="userPassword" value={form.userPassword} onChange={handleChange}
                         placeholder="Create a strong password" className={inputCls} required />
                </div>

                <button
                    type="submit"
                    disabled={loading || fetchingLoc}
                    className="w-full py-2.5 bg-cyan-600 text-white text-sm font-semibold rounded-lg hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:hover:scale-100 transition-all flex items-center justify-center gap-2"
                >
                  {loading && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {loading ? 'Creating account…' : 'Create Account'}
                </button>
              </form>

              <p className="text-center text-sm text-gray-400 mt-6">
                Already have an account?{' '}
                <Link to="/login" className="text-cyan-400 font-medium hover:underline">Sign in</Link>
              </p>
            </div>
          </div>
        </div>
      </div>
  );
}