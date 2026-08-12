/* ==========================================================================
   MULTI-BRAND STOCK MANAGEMENT - API fetch wrapper
   ========================================================================== */

const API_BASE = window.location.protocol === 'file:' ? 'http://localhost:3000/api' : '/api';

const API = {
  // Token Storage Management
  getToken() {
    return localStorage.getItem('token');
  },

  setToken(token) {
    localStorage.setItem('token', token);
  },

  removeToken() {
    localStorage.removeItem('token');
  },

  getUser() {
    const userStr = localStorage.getItem('user');
    if (!userStr) return null;
    try {
      return JSON.parse(userStr);
    } catch (e) {
      return null;
    }
  },

  setUser(user) {
    localStorage.setItem('user', JSON.stringify(user));
  },

  removeUser() {
    localStorage.removeItem('user');
  },

  isAuthenticated() {
    return !!this.getToken();
  },

  // Base Request Handler
  async request(endpoint, options = {}) {
    let cleanEndpoint = endpoint;
    if (endpoint.startsWith('/api/')) {
      cleanEndpoint = endpoint.substring(4);
    } else if (endpoint.startsWith('api/')) {
      cleanEndpoint = '/' + endpoint.substring(4);
    } else if (!endpoint.startsWith('/')) {
      cleanEndpoint = '/' + endpoint;
    }
    const url = `${API_BASE}${cleanEndpoint}`;
    
    // Set headers
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    // Inject token if authenticated
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const config = {
      ...options,
      headers,
    };

    try {
      const response = await fetch(url, config);
      const data = await response.json();

      if (!response.ok) {
        // Handle expiration or unauthorized access
        if (response.status === 401 || response.status === 403) {
          this.removeToken();
          this.removeUser();
          
          // Show error toast if available, then redirect
          if (window.showToast) {
            window.showToast(data.error || 'Sesi Anda telah berakhir.', 'danger');
          }
          
          setTimeout(() => {
            window.location.hash = '#/login';
            window.location.reload();
          }, 1500);
        }
        
        throw new Error(data.error || `HTTP error! status: ${response.status}`);
      }

      return data;
    } catch (error) {
      console.error(`API Request to ${endpoint} failed:`, error);
      throw error;
    }
  },

  // API Verb Helpers
  async get(endpoint, params = {}) {
    let queryStr = '';
    const cleanParams = {};
    
    // Filter out null/undefined params
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
        cleanParams[key] = params[key];
      }
    });

    if (Object.keys(cleanParams).length > 0) {
      queryStr = '?' + new URLSearchParams(cleanParams).toString();
    }
    
    return this.request(`${endpoint}${queryStr}`, { method: 'GET' });
  },

  async post(endpoint, body = {}) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  async put(endpoint, body = {}) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  async delete(endpoint) {
    return this.request(endpoint, {
      method: 'DELETE'
    });
  }
};

// Globalize for application script
window.API = API;
