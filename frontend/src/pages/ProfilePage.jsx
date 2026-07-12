import { useState, useEffect } from 'react';
import { getProfile, updateProfile, verifyAadhaar, deleteAccount } from '../api/authService';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

function Section({ title, children }) {
  return (
      <div className="bg-gray-800/50 border border-gray-700 rounded-2xl p-6 mb-4">
        <h2 className="text-base font-semibold text-gray-100 mb-5">{title}</h2>
        {children}
      </div>
  );
}

const inputCls = 'w-full px-3.5 py-2.5 bg-gray-900/50 border border-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 transition-all';

export default function ProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [editForm, setEditForm] = useState({
    userFullName: '',
    userCity: '',
    userState: '',
    userPincode: '', // <-- ADDED
    userDob: ''
  });

  const [pincode, setPincode] = useState('');
  const [fetchingLoc, setFetchingLoc] = useState(false);
  const [aadhaar, setAadhaar] = useState('');
  const [updating, setUpdating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  useEffect(() => {
    getProfile()
        .then((r) => {
          setProfile(r.data);
          setEditForm({
            userFullName: r.data.userFullName || '',
            userCity: r.data.userCity || '',
            userState: r.data.userState || '',
            userPincode: r.data.userPincode || '', // <-- ADDED
            userDob: r.data.userDob || '',
          });
          setPincode(r.data.userPincode || '');
        })
        .catch(() => {});
  }, []);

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
          setEditForm(f => ({
            ...f,
            userCity: postOffice.District,
            userState: postOffice.State,
            userPincode: val // <-- ADDED
          }));
          toast.success(`Location set to ${postOffice.District}`);
        } else {
          toast.error("Invalid PIN Code");
        }
      } catch (err) {
        toast.error("Could not fetch location data");
      } finally {
        setFetchingLoc(false);
      }
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setUpdating(true);
    try {
      await updateProfile(editForm);
      toast.success('Profile updated successfully');
      setProfile((p) => ({ ...p, ...editForm }));
    } catch {
      // Interceptor handles toast
    } finally {
      setUpdating(false);
    }
  };

  const handleVerifyAadhaar = async (e) => {
    e.preventDefault();
    if (!/^\d{12}$/.test(aadhaar)) {
      toast.error('Aadhaar must be exactly 12 digits.');
      return;
    }
    setVerifying(true);
    try {
      await verifyAadhaar(aadhaar);
      toast.success('Aadhaar verified successfully!');
      setProfile((p) => ({ ...p, verificationStatus: 'VERIFIED' }));
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch {
      // Interceptor handles toast
    } finally {
      setVerifying(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      toast.success('Account deleted. Goodbye!');
      logout();
      navigate('/');
    } catch {
      setDeleting(false);
    }
  };

  if (!profile) {
    return (
        <div className="page-wrapper flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-cyan-500 border-t-transparent" />
        </div>
    );
  }

  return (
      <div className="page-wrapper max-w-2xl mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-100">My Profile</h1>
          <p className="text-gray-400 text-sm mt-1">Manage your account information</p>
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${profile.verificationStatus === 'VERIFIED' ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20' : 'bg-gray-800 text-gray-400 border border-gray-700'}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${profile.verificationStatus === 'VERIFIED' ? 'bg-cyan-500' : 'bg-gray-500'}`} />
          {profile.verificationStatus === 'VERIFIED' ? 'Aadhaar Verified' : 'Aadhaar Not Verified'}
        </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            {profile.userCity ? `${profile.userCity}, ${profile.userState} - ${profile.userPincode}` : 'Location not set'}
        </span>
        </div>

        <Section title="Personal Information">
          <form onSubmit={handleUpdate} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">Full Name</label>
              <input type="text" value={editForm.userFullName} onChange={(e) => setEditForm(f => ({ ...f, userFullName: e.target.value }))}
                     className={inputCls} required />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">Update PIN Code</label>
                <div className="relative">
                  <input
                      type="text"
                      value={pincode}
                      onChange={handlePincodeChange}
                      placeholder="Enter 6-digit PIN"
                      maxLength={6}
                      className={inputCls}
                  />
                  {fetchingLoc && (
                      <span className="absolute right-3 top-3 w-4 h-4 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
                  )}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">Date of Birth</label>
                <input type="date" value={editForm.userDob} onChange={(e) => setEditForm(f => ({ ...f, userDob: e.target.value }))}
                       className={inputCls} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">City (Auto-filled)</label>
                <input type="text" value={editForm.userCity} readOnly className={`${inputCls} bg-gray-950/50 cursor-not-allowed border-dashed`} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1.5">State (Auto-filled)</label>
                <input type="text" value={editForm.userState} readOnly className={`${inputCls} bg-gray-950/50 cursor-not-allowed border-dashed`} />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button type="submit" disabled={updating || fetchingLoc}
                      className="px-5 py-2 bg-cyan-600 text-white text-sm font-medium rounded-lg hover:bg-cyan-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:hover:scale-100 transition-all flex items-center gap-2">
                {updating && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {updating ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Section>

        {profile.verificationStatus !== 'VERIFIED' && (
            <Section title="Verify Aadhaar">
              <form onSubmit={handleVerifyAadhaar} className="flex gap-3">
                <input
                    type="text"
                    value={aadhaar}
                    onChange={(e) => setAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="Enter 12-digit Aadhaar number"
                    className={`flex-1 ${inputCls}`}
                    maxLength={12}
                />
                <button type="submit" disabled={verifying}
                        className="px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 disabled:hover:scale-100 transition-all whitespace-nowrap flex items-center gap-2">
                  {verifying && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  {verifying ? 'Verifying…' : 'Verify'}
                </button>
              </form>
            </Section>
        )}

        <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6">
          <h2 className="text-base font-semibold text-red-400 mb-2">Danger Zone</h2>
          <p className="text-sm text-gray-400 mb-4">
            Deleting your account is irreversible. All your active listings will be removed.
          </p>
          {!showDelete ? (
              <button onClick={() => setShowDelete(true)}
                      className="px-4 py-2 border border-red-500/30 text-red-400 text-sm font-medium rounded-lg hover:bg-red-500/10 hover:scale-[1.02] active:scale-95 transition-all">
                Delete Account
              </button>
          ) : (
              <div className="flex gap-3 items-center">
                <span className="text-sm text-gray-300">Are you absolutely sure?</span>
                <button onClick={handleDelete} disabled={deleting}
                        className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-500 hover:scale-[1.02] active:scale-95 disabled:opacity-60 transition-all flex items-center gap-2">
                  {deleting && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  Yes, Delete
                </button>
                <button onClick={() => setShowDelete(false)} className="text-sm text-gray-400 hover:text-gray-200">
                  Cancel
                </button>
              </div>
          )}
        </div>
      </div>
  );
}