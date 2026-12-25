import { useRef, useState } from 'react';
import { submitLead } from '../../../lib/submitLead';

export default function ContactForm() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    company: '',
    phone: '',
    industry: '',
    message: '',
    interest: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  // When the form was shown; forms sent within seconds are treated as bots.
  const startedAt = useRef(performance.now());
  const [website, setWebsite] = useState(''); // honeypot

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitStatus('idle');
    setErrorMessage('');

    // Validate message length
    if (formData.message.length > 500) {
      setErrorMessage('Message must be 500 characters or less');
      setIsSubmitting(false);
      setSubmitStatus('error');
      return;
    }

    const error = await submitLead('contact', { ...formData, website }, startedAt.current);
    if (error) {
      setSubmitStatus('error');
      setErrorMessage(error);
    } else {
      setSubmitStatus('success');
      setFormData({ name: '', email: '', company: '', phone: '', industry: '', message: '', interest: '' });
    }
    setIsSubmitting(false);
  };

  const remainingChars = 500 - formData.message.length;

  return (
    <section id="contact" className="pm-section bg-white">
      <div className="pm-container">
        <div className="grid lg:grid-cols-[1fr_1.1fr] gap-12 lg:gap-20 items-start">
          {/* Left Side - Info */}
          <div>
            <p className="pm-eyebrow mb-6">Contact</p>
            <h2 className="pm-h2 mb-6">
              Get started with <span className="pm-accent text-cyan-700">SigmaSense AI</span>
            </h2>
            <p className="pm-lead mb-10">
              Ready to transform your operations? Fill out the form and our team will reach out to schedule a personalized demo and discuss how we can help achieve your process improvement goals.
            </p>

            <div className="space-y-6">
              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 bg-cyan-50 ring-1 ring-cyan-100 rounded-xl flex items-center justify-center flex-shrink-0">
                  <i aria-hidden="true" className="ri-time-line text-cyan-700 text-xl"></i>
                </div>
                <div>
                  <h3 className="font-semibold text-[#0B1F29] mb-1">Quick Response</h3>
                  <p className="text-slate-600">We'll get back to you within 24 hours</p>
                </div>
              </div>

              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 bg-cyan-50 ring-1 ring-cyan-100 rounded-xl flex items-center justify-center flex-shrink-0">
                  <i aria-hidden="true" className="ri-shield-check-line text-cyan-700 text-xl"></i>
                </div>
                <div>
                  <h3 className="font-semibold text-[#0B1F29] mb-1">Secure & Private</h3>
                  <p className="text-slate-600">Your information is protected and never shared</p>
                </div>
              </div>

              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 bg-cyan-50 ring-1 ring-cyan-100 rounded-xl flex items-center justify-center flex-shrink-0">
                  <i aria-hidden="true" className="ri-gift-line text-cyan-700 text-xl"></i>
                </div>
                <div>
                  <h3 className="font-semibold text-[#0B1F29] mb-1">Free Trial Included</h3>
                  <p className="text-slate-600">Start with a 14-day free trial, no credit card required</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Side - Form */}
          <div className="pm-card p-6 sm:p-8 lg:p-10">
            <form 
              id="contact-form"
              onSubmit={handleSubmit} 
              className="relative space-y-6"
            >
              {/* Honeypot: hidden from people, filled by bots. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="contact-website">Website</label>
                <input id="contact-website" type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
              </div>

              <div>
                <label htmlFor="name" className="block text-sm font-medium text-slate-800 mb-2">
                  Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  autoComplete="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow"
                  placeholder="John Smith"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-800 mb-2">
                  Work Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow"
                  placeholder="john@company.com"
                />
              </div>

              <div>
                <label htmlFor="company" className="block text-sm font-medium text-slate-800 mb-2">
                  Company Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="company"
                  name="company"
                  autoComplete="organization"
                  value={formData.company}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow"
                  placeholder="Acme Manufacturing"
                />
              </div>

              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-slate-800 mb-2">
                  Phone Number
                </label>
                <input
                  type="tel"
                  id="phone"
                  name="phone"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow"
                  placeholder="+1 (555) 123-4567"
                />
              </div>

              <div>
                <label htmlFor="industry" className="block text-sm font-medium text-slate-800 mb-2">
                  Industry <span className="text-red-500">*</span>
                </label>
                <select
                  id="industry"
                  name="industry"
                  value={formData.industry}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 pr-8 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow cursor-pointer"
                >
                  <option value="">Select your industry</option>
                  <option value="Automotive">Automotive</option>
                  <option value="Aerospace">Aerospace</option>
                  <option value="Electronics">Electronics</option>
                  <option value="Pharmaceuticals">Pharmaceuticals</option>
                  <option value="Food & Beverage">Food & Beverage</option>
                  <option value="Chemical">Chemical</option>
                  <option value="Textile">Textile</option>
                  <option value="Metal Fabrication">Metal Fabrication</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="interest" className="block text-sm font-medium text-slate-800 mb-2">
                  I'm interested in <span className="text-red-500">*</span>
                </label>
                <select
                  id="interest"
                  name="interest"
                  value={formData.interest}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 pr-8 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow cursor-pointer"
                >
                  <option value="">Select an option</option>
                  <option value="Scheduling a Demo">Scheduling a Demo</option>
                  <option value="Starting Free Trial">Starting Free Trial</option>
                  <option value="Pricing Information">Pricing Information</option>
                  <option value="Technical Questions">Technical Questions</option>
                  <option value="Partnership Opportunities">Partnership Opportunities</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-medium text-slate-800 mb-2">
                  Message
                </label>
                <textarea
                  id="message"
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  rows={4}
                  maxLength={500}
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 text-base min-h-[48px] transition-shadow resize-none"
                  placeholder="Tell us about your process improvement goals..."
                />
                <div className="mt-1 text-right">
                  <span className={`text-xs ${remainingChars < 50 ? 'text-red-500' : 'text-gray-500'}`}>
                    {remainingChars} characters remaining
                  </span>
                </div>
              </div>

              {/* Status Messages */}
              {submitStatus === 'success' && (
                <div className="p-4 bg-green-50 border border-green-200 rounded-lg flex items-start space-x-3">
                  <i className="ri-checkbox-circle-fill text-green-600 text-xl flex-shrink-0"></i>
                  <div>
                    <p className="text-green-800 font-semibold">Thank you for your interest!</p>
                    <p className="text-green-700 text-sm">We've received your message and will get back to you within 24 hours.</p>
                  </div>
                </div>
              )}

              {submitStatus === 'error' && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start space-x-3">
                  <i className="ri-error-warning-fill text-red-600 text-xl flex-shrink-0"></i>
                  <div>
                    <p className="text-red-800 font-semibold">Submission Failed</p>
                    <p className="text-red-700 text-sm">{errorMessage || 'Please try again or contact us directly.'}</p>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="pm-btn pm-btn--primary w-full"
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center space-x-2">
                    <i className="ri-loader-4-line animate-spin"></i>
                    <span>Submitting...</span>
                  </span>
                ) : (
                  'Submit Request'
                )}
              </button>

              <p className="text-xs text-gray-500 text-center">
                By submitting this form, you agree to our{' '}
                <a href="/privacy" className="underline hover:text-slate-700">Privacy Policy</a> and{' '}
                <a href="/terms" className="underline hover:text-slate-700">Terms of Service</a>
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}
