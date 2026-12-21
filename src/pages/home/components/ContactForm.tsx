import { useState } from 'react';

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

    try {
      // Prepare form data in application/x-www-form-urlencoded format
      const formBody = new URLSearchParams();
      Object.entries(formData).forEach(([key, value]) => {
        if (value) {
          formBody.append(key, value);
        }
      });

      const response = await fetch('https://readdy.ai/api/form/d4n6rc9btbscp07qba2g', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formBody.toString()
      });

      if (response.ok) {
        setSubmitStatus('success');
        // Reset form
        setFormData({
          name: '',
          email: '',
          company: '',
          phone: '',
          industry: '',
          message: '',
          interest: ''
        });
      } else {
        throw new Error('Submission failed');
      }
    } catch (error) {
      setSubmitStatus('error');
      setErrorMessage('Failed to submit form. Please try again.');
      console.error('Form submission error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const remainingChars = 500 - formData.message.length;

  return (
    <section id="contact" className="site-section contact" aria-labelledby="contact-title">
      <div className="wrap contact-grid">
        <div>
          <h2 id="contact-title" className="site-h2">Talk to the team.</h2>
          <p className="site-lead">
            Tell us about your operations and the KPIs you want to improve. We’ll set up a demo with examples close to your own.
          </p>
          <dl className="contact-facts">
            <div><dt>Response</dt><dd>Within 24 hours</dd></div>
            <div><dt>Your details</dt><dd>Used only to reply to you</dd></div>
            <div><dt>Free trial</dt><dd>14 days, no credit card</dd></div>
          </dl>
        </div>

        <form id="contact-form" onSubmit={handleSubmit} data-readdy-form className="contact-form" noValidate={false}>
          <div className="field">
            <label htmlFor="name">Full name <span aria-hidden="true">*</span></label>
            <input type="text" id="name" name="name" value={formData.name} onChange={handleChange} required autoComplete="name" />
          </div>
          <div className="field">
            <label htmlFor="email">Work email <span aria-hidden="true">*</span></label>
            <input type="email" id="email" name="email" value={formData.email} onChange={handleChange} required autoComplete="email" />
          </div>
          <div className="field">
            <label htmlFor="company">Organization <span aria-hidden="true">*</span></label>
            <input type="text" id="company" name="company" value={formData.company} onChange={handleChange} required autoComplete="organization" />
          </div>
          <div className="field">
            <label htmlFor="phone">Phone <span className="field-opt">optional</span></label>
            <input type="tel" id="phone" name="phone" value={formData.phone} onChange={handleChange} autoComplete="tel" />
          </div>
          <div className="field">
            <label htmlFor="industry">Industry <span aria-hidden="true">*</span></label>
            <select id="industry" name="industry" value={formData.industry} onChange={handleChange} required>
              <option value="">Select your industry</option>
              <option value="Hospital / Health System">Hospital or health system</option>
              <option value="Clinical Laboratory">Clinical laboratory</option>
              <option value="Pharmaceuticals">Pharmaceuticals</option>
              <option value="Automotive">Automotive</option>
              <option value="Aerospace">Aerospace</option>
              <option value="Electronics">Electronics</option>
              <option value="Food & Beverage">Food &amp; beverage</option>
              <option value="Chemical">Chemical</option>
              <option value="Textile">Textile</option>
              <option value="Metal Fabrication">Metal fabrication</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="interest">I’m interested in <span aria-hidden="true">*</span></label>
            <select id="interest" name="interest" value={formData.interest} onChange={handleChange} required>
              <option value="">Select an option</option>
              <option value="Scheduling a Demo">A demo</option>
              <option value="Starting Free Trial">Starting a free trial</option>
              <option value="Pricing Information">Pricing</option>
              <option value="Technical Questions">Technical questions</option>
              <option value="Partnership Opportunities">Partnerships</option>
              <option value="Other">Something else</option>
            </select>
          </div>
          <div className="field field--wide">
            <label htmlFor="message">Message <span className="field-opt">optional</span></label>
            <textarea id="message" name="message" value={formData.message} onChange={handleChange} rows={4} maxLength={500}
              aria-describedby="message-count" />
            <span id="message-count" className={`field-count num${remainingChars < 50 ? ' is-low' : ''}`}>
              {remainingChars} characters left
            </span>
          </div>

          <div className="field--wide" aria-live="polite">
            {submitStatus === 'success' && (
              <p className="form-status form-status--ok">
                <strong>Thanks, we have your message.</strong> We’ll reply within 24 hours.
              </p>
            )}
            {submitStatus === 'error' && (
              <p className="form-status form-status--err" role="alert">
                <strong>Your message wasn’t sent.</strong> {errorMessage || 'Please try again.'}
              </p>
            )}
          </div>

          <div className="field--wide contact-submit">
            <button type="submit" disabled={isSubmitting} className="ts-button ts-button--ink">
              {isSubmitting ? 'Sending…' : 'Send message'}
            </button>
            <p>By sending this form you agree to our Privacy Policy and Terms of Service.</p>
          </div>
        </form>
      </div>
    </section>
  );
}
