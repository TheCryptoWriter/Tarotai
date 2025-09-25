import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, query, where, orderBy, getDocs } from 'firebase/firestore';
import { tarotCardsData } from './data/tarotCardsData';
import { tarotPatternsData } from './data/tarotPatternsData';
import './App.css';

// Helper: fuzzy pattern matching
function calculateSpreadMatchScore(pattern, identifiedCards) {
  // Score based on card count match and thematic keyword overlap
  const cardCountMatch = (pattern.cards.length === identifiedCards.length) ? 1 : 0.5;
  
  // Gather thematic keywords from identified cards
  const identifiedKeywords = new Set();
  identifiedCards.forEach(card => {
    const data = tarotCardsData[card.name];
    if (data) {
      data.thematicKeywords.forEach(k => identifiedKeywords.add(k));
    }
  });

  // Calculate overlap with pattern keywords
  let overlapCount = 0;
  pattern.themeKeywords.forEach(k => {
    if (identifiedKeywords.has(k)) overlapCount++;
  });

  const thematicMatch = overlapCount / pattern.themeKeywords.length;
  // Combined weighted score
  return 0.7 * cardCountMatch + 0.3 * thematicMatch;
}

function App() {
  const [currentStep, setCurrentStep] = useState('upload'); // 'upload', 'suggestions', 'spread_display'
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [identifiedCards, setIdentifiedCards] = useState([]); // {name, orientation}[]
  const [matchedPatterns, setMatchedPatterns] = useState([]);
  const [selectedPattern, setSelectedPattern] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [modalMessage, setModalMessage] = useState('');
  const [showCardDetailModal, setShowCardDetailModal] = useState(false);
  const [cardDetail, setCardDetail] = useState(null);
  const [userQuestion, setUserQuestion] = useState('');
  const [aiInterpretation, setAiInterpretation] = useState('');
  const [generatingInterpretation, setGeneratingInterpretation] = useState(false);
  const [user, setUser] = useState(null);
  const [readingsHistory, setReadingsHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  
  // Firebase configuration
  const firebaseConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY || process.env.REACT_APP_FIREBASE_API_KEY,
    authDomain: `${process.env.VITE_FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID}.firebaseapp.com`,
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID,
    storageBucket: `${process.env.VITE_FIREBASE_PROJECT_ID || process.env.REACT_APP_FIREBASE_PROJECT_ID}.firebasestorage.app`,
    appId: process.env.VITE_FIREBASE_APP_ID || process.env.REACT_APP_FIREBASE_APP_ID,
  };
  
  // Initialize Firebase
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // Firebase authentication and initialization
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUser(user);
        loadReadingsHistory(user.uid);
      } else {
        // Sign in anonymously for guest users
        signInAnonymously(auth).catch(console.error);
      }
    });
    
    return () => unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  
  // Load readings history from Firestore
  const loadReadingsHistory = async (userId) => {
    try {
      const q = query(
        collection(db, 'readings'),
        where('userId', '==', userId),
        orderBy('timestamp', 'desc')
      );
      const querySnapshot = await getDocs(q);
      const readings = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        timestamp: doc.data().timestamp?.toDate()
      }));
      setReadingsHistory(readings);
    } catch (error) {
      console.error('Error loading readings history:', error);
    }
  };
  
  // Save reading to Firestore
  const saveReading = async () => {
    if (!user || !selectedPattern || !identifiedCards.length) {
      showMessage('Unable to save reading at this time.');
      return;
    }
    
    try {
      const readingData = {
        userId: user.uid,
        timestamp: new Date(),
        question: userQuestion,
        cards: identifiedCards,
        pattern: {
          name: selectedPattern.name,
          description: selectedPattern.description
        },
        interpretation: aiInterpretation
      };
      
      await addDoc(collection(db, 'readings'), readingData);
      showMessage('Reading saved successfully!');
      loadReadingsHistory(user.uid);
    } catch (error) {
      console.error('Error saving reading:', error);
      showMessage('Error saving reading. Please try again.');
    }
  };

  const showMessage = (message) => {
    setModalMessage(message);
    setShowModal(true);
  };
  const closeModal = () => {
    setShowModal(false);
    setModalMessage('');
  };
  const closeCardDetailModal = () => {
    setShowCardDetailModal(false);
    setCardDetail(null);
  };

  // Handle file input change
  const handleImageChange = (event) => {
    const file = event.target.files[0];
    if (file) {
      setSelectedImage(file);
      const url = URL.createObjectURL(file);
      setImagePreviewUrl(url);
    } else {
      setSelectedImage(null);
      setImagePreviewUrl('');
    }
  };

  // Convert image file to base64
  const getImageBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = error => reject(error);
      reader.readAsDataURL(file);
    });
  };

  // Generate AI-driven interpretation for the selected spread
  const generateSpreadInterpretation = async (cards, pattern, question) => {
    setGeneratingInterpretation(true);
    try {
      const cardDescriptions = cards.map(card => {
        const cardData = tarotCardsData[card.name];
        return `${card.name} (${card.orientation}): ${cardData?.meaning || 'Unknown meaning'}`;
      }).join(', ');

      const questionContext = question ? `The user's question is: "${question}". ` : '';
      const spreadContext = pattern ? `This is a ${pattern.name} spread: ${pattern.description}. ` : '';
      
      const interpretationPrompt = `${questionContext}${spreadContext}The cards drawn are: ${cardDescriptions}. 

Provide a comprehensive, personalized tarot reading interpretation that:
1. Addresses the user's question (if provided)
2. Explains how the cards work together in this spread
3. Offers meaningful guidance and insights
4. Considers the card orientations and their significance
5. Provides actionable advice

Make the reading personal, insightful, and encouraging while being honest about any challenges revealed.`;

      const payload = {
        contents: [{
          role: "user",
          parts: [{ text: interpretationPrompt }]
        }]
      };

      const apiKey = process.env.REACT_APP_GEMINI_API_KEY || process.env.GEMINI_API_KEY || "";
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`Failed to generate interpretation: ${response.status}`);
      }

      const result = await response.json();
      const interpretation = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (interpretation) {
        setAiInterpretation(interpretation);
      } else {
        setAiInterpretation('Unable to generate interpretation at this time.');
      }
    } catch (err) {
      console.error('Error generating interpretation:', err);
      setAiInterpretation('Error generating interpretation. Please try again.');
    } finally {
      setGeneratingInterpretation(false);
    }
  };

  const identifyTarotCard = async () => {
    if (!selectedImage) {
      showMessage("Please upload an image first.");
      return;
    }

    setLoading(true);
    setError('');
    setIdentifiedCards([]);
    setMatchedPatterns([]);
    setSelectedPattern(null);
    closeCardDetailModal();

    try {
      const base64ImageData = await getImageBase64(selectedImage);
      const prompt = "Identify the tarot card(s) in this image, including whether each is upright or reversed. Also identify their positions if this appears to be a specific spread layout (e.g., 'Past position: The Fool (Upright)', 'Present position: The Magician (Reversed)'). If you can't determine positions, just provide card names and orientations. Provide only the card names, orientations, and positions if identifiable, separated by commas if more than one. Do not provide any interpretations or extra text. Be precise with the card names and orientations.";

      const chatHistory = [];
      chatHistory.push({ role: "user", parts: [{ text: prompt }] });
      chatHistory.push({
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: selectedImage.type,
              data: base64ImageData
            }
          }
        ]
      });

      const payload = { contents: chatHistory };
      // Use environment variable for API key - this is managed securely by Replit integrations
      const apiKey = process.env.REACT_APP_GEMINI_API_KEY || process.env.GEMINI_API_KEY || "";
      if (!apiKey) {
        showMessage("API key not configured. Please contact support.");
        setLoading(false);
        return;
      }
      
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

      let response;
      let retryCount = 0;
      const maxRetries = 3;
      const delay = (ms) => new Promise(res => setTimeout(res, ms));

      while (retryCount < maxRetries) {
        try {
          response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          if (response.status === 429) {
            retryCount++;
            await delay(Math.pow(2, retryCount) * 1000);
            continue;
          }
          break;
        } catch (fetchError) {
          console.error("Fetch error:", fetchError);
          retryCount++;
          if (retryCount >= maxRetries) throw fetchError;
          await delay(Math.pow(2, retryCount) * 1000);
        }
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error.message || `API request failed with status: ${response.status}`);
      }

      const result = await response.json();
      const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (text) {
        const rawIdentified = text.split(',').map(s => s.trim()).filter(s => s !== '');
        const validIdentifiedCards = rawIdentified.map(item => {
          // Try to match "Name (Orientation)" format first
          let match = item.match(/(.+)\s*\((Upright|Reversed)\)/i);
          let name, orientation;
          
          if (match && match.length === 3) {
            name = match[1].trim();
            orientation = match[2].toLowerCase() === 'upright' ? 'Upright' : 'Reversed';
          } else {
            // If no orientation specified, default to Upright and use the whole string as name
            name = item.trim();
            orientation = 'Upright';
          }
          
          // Clean up common variations in card names
          name = name.replace(/^The\s+/i, 'The '); // Standardize "The" prefix
          name = name.replace(/\s+/g, ' '); // Remove extra spaces
          
          // Check if we have this card in our data
          if (tarotCardsData[name]) {
            return { name, orientation };
          }
          
          // Try without "The" prefix for Major Arcana
          const nameWithoutThe = name.replace(/^The\s+/i, '');
          if (tarotCardsData[nameWithoutThe]) {
            return { name: nameWithoutThe, orientation };
          }
          
          // Try with "The" prefix for Major Arcana
          const nameWithThe = `The ${nameWithoutThe}`;
          if (tarotCardsData[nameWithThe]) {
            return { name: nameWithThe, orientation };
          }
          
          return null;
        }).filter(c => c !== null);

        if (validIdentifiedCards.length === 0) {
          showMessage("No valid tarot cards identified. Please check the image and try again.");
          setLoading(false);
          return;
        }

        setIdentifiedCards(validIdentifiedCards);

        // Match tarot spreads based on cards found
        const scoredPatterns = tarotPatternsData.map(pattern => ({
          pattern,
          score: calculateSpreadMatchScore(pattern, validIdentifiedCards)
        }));
        scoredPatterns.sort((a, b) => b.score - a.score);

        // Select top 3 suggestions
        const topMatches = scoredPatterns.filter(p => p.score > 0).slice(0, 3).map(p => p.pattern);
        setMatchedPatterns(topMatches);

        setCurrentStep('suggestions');
      } else {
        showMessage("Failed to identify cards in the image.");
      }
    } catch (err) {
      console.error(err);
      setError(`Error during card identification: ${err.message}`);
      showMessage(`Error during card identification: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Handle selecting a spread pattern
  const handleSelectPattern = async (pattern) => {
    setSelectedPattern(pattern);
    setCurrentStep('spread_display');
    
    // Generate AI interpretation when spread is selected
    await generateSpreadInterpretation(identifiedCards, pattern, userQuestion);
  };

  // Handle clicking a card to show details
  const handleCardClick = (card) => {
    if (!tarotCardsData[card.name]) return;
    const cardInfo = tarotCardsData[card.name];
    // Compose contextual sentence - simple example here
    let contextSentence = `The card ${card.name} represents ${cardInfo.meaning.toLowerCase()}.`;
    if (selectedPattern) {
      const relatedCards = identifiedCards.filter(c => c.name !== card.name);
      if (relatedCards.length > 0) {
        contextSentence += ` Its meaning is influenced by cards like ${relatedCards.map(c => c.name).join(', ')} in this spread.`;
      }
    }
    setCardDetail({
      name: card.name,
      orientation: card.orientation,
      meaning: cardInfo.meaning,
      sentiment: cardInfo.sentiment,
      contextSentence
    });
    setShowCardDetailModal(true);
  };

  // Restart flow to upload a new image
  const resetFlow = () => {
    setSelectedImage(null);
    setImagePreviewUrl('');
    setIdentifiedCards([]);
    setMatchedPatterns([]);
    setSelectedPattern(null);
    setError('');
    setUserQuestion('');
    setAiInterpretation('');
    setCurrentStep('upload');
    closeCardDetailModal();
  };

  return (
    <div className="app-container">
      <h1>Tarot Card Interpreter</h1>

      {/* Step 1: Upload */}
      {currentStep === 'upload' && (
        <div>
          <div style={{ marginBottom: '20px' }}>
            <label htmlFor="question" style={{ display: 'block', marginBottom: '10px', fontWeight: 'bold' }}>
              What question would you like guidance on? (Optional)
            </label>
            <textarea
              id="question"
              value={userQuestion}
              onChange={(e) => setUserQuestion(e.target.value)}
              placeholder="e.g., What should I focus on in my career? How can I improve my relationship?"
              style={{
                width: '100%',
                minHeight: '80px',
                padding: '10px',
                border: '1px solid #ccc',
                borderRadius: '5px',
                fontSize: '16px'
              }}
            />
          </div>
          <div style={{ marginBottom: '20px' }}>
            <label htmlFor="file-upload" style={{ display: 'block', marginBottom: '10px', fontWeight: 'bold' }}>
              Upload your tarot card image:
            </label>
            <input id="file-upload" type="file" accept="image/*" onChange={handleImageChange} />
          </div>
          {imagePreviewUrl && <img src={imagePreviewUrl} alt="Preview" style={{ maxWidth: '300px', marginBottom: '20px' }} />}
          <button onClick={identifyTarotCard} disabled={loading || !selectedImage}>
            {loading ? 'Analyzing...' : 'Identify Cards'}
          </button>
          {error && <p style={{ color: 'red' }}>{error}</p>}
        </div>
      )}

      {/* Step 2: Spread Suggestions */}
      {currentStep === 'suggestions' && (
        <div>
          <h2>Suggested Spread Patterns</h2>
          {matchedPatterns.length === 0 && <p>No spread suggestions available.</p>}
          <ul>
            {matchedPatterns.map(pattern => (
              <li key={pattern.name} style={{ cursor: 'pointer', marginBottom: '10px' }}>
                <b onClick={() => handleSelectPattern(pattern)}>{pattern.name}</b>
                <p>{pattern.description}</p>
              </li>
            ))}
          </ul>
          <button onClick={resetFlow}>Upload Another Image</button>
        </div>
      )}

      {/* Step 3: Spread Display */}
      {currentStep === 'spread_display' && selectedPattern && (
        <div>
          <h2>{selectedPattern.name}</h2>
          <p>{selectedPattern.description}</p>
          
          {userQuestion && (
            <div style={{ backgroundColor: '#f0f8ff', padding: '15px', borderRadius: '8px', marginBottom: '20px' }}>
              <h3>Your Question:</h3>
              <p style={{ fontStyle: 'italic' }}>"{userQuestion}"</p>
            </div>
          )}
          
          <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap', marginBottom: '20px' }}>
            {identifiedCards.map((card, index) => (
              <div key={index} onClick={() => handleCardClick(card)} style={{ 
                border: '1px solid #ccc', 
                padding: '15px', 
                cursor: 'pointer', 
                width: '180px',
                borderRadius: '8px',
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
                transition: 'transform 0.2s',
                ':hover': { transform: 'scale(1.05)' }
              }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: '16px' }}>{card.name}</h3>
                <p style={{ margin: '5px 0', fontSize: '14px' }}>Orientation: <strong>{card.orientation}</strong></p>
                <p style={{ margin: '5px 0', fontSize: '14px' }}>Sentiment: <strong>{tarotCardsData[card.name]?.sentiment}</strong></p>
                <p style={{ margin: '5px 0', fontSize: '12px', color: '#666' }}>Click for details</p>
              </div>
            ))}
          </div>
          
          <div style={{ backgroundColor: '#f9f9f9', padding: '20px', borderRadius: '8px', marginBottom: '20px' }}>
            <h3>AI-Generated Reading:</h3>
            {generatingInterpretation ? (
              <div style={{ textAlign: 'center', padding: '20px' }}>
                <p>🔮 Generating your personalized reading...</p>
                <div style={{ 
                  width: '30px', 
                  height: '30px', 
                  border: '3px solid #f3f3f3',
                  borderTop: '3px solid #4CAF50',
                  borderRadius: '50%',
                  animation: 'spin 1s linear infinite',
                  margin: '10px auto'
                }}></div>
              </div>
            ) : aiInterpretation ? (
              <div style={{ lineHeight: '1.6', fontSize: '16px' }}>
                <p>{aiInterpretation}</p>
              </div>
            ) : (
              <p>Unable to generate interpretation at this time.</p>
            )}
          </div>
          
          <div style={{ textAlign: 'center' }}>
            <button onClick={resetFlow} style={{ marginRight: '10px' }}>New Reading</button>
            <button onClick={() => window.print()} style={{ backgroundColor: '#2196F3', marginRight: '10px' }}>Print Reading</button>
            <button onClick={() => {
              const canvas = document.createElement('canvas');
              const ctx = canvas.getContext('2d');
              canvas.width = 800;
              canvas.height = 600;
              
              // Create a simple visual representation
              ctx.fillStyle = '#f0f8ff';
              ctx.fillRect(0, 0, 800, 600);
              ctx.fillStyle = '#333';
              ctx.font = '24px Arial';
              ctx.textAlign = 'center';
              ctx.fillText(selectedPattern.name, 400, 50);
              
              // Draw cards
              identifiedCards.forEach((card, index) => {
                const x = 100 + (index % 3) * 200;
                const y = 100 + Math.floor(index / 3) * 150;
                ctx.fillStyle = '#fff';
                ctx.fillRect(x, y, 150, 100);
                ctx.strokeStyle = '#333';
                ctx.strokeRect(x, y, 150, 100);
                ctx.fillStyle = '#333';
                ctx.font = '12px Arial';
                ctx.fillText(card.name, x + 75, y + 30);
                ctx.fillText(`(${card.orientation})`, x + 75, y + 50);
              });
              
              // Download the canvas as image
              const link = document.createElement('a');
              link.download = `tarot-spread-${Date.now()}.png`;
              link.href = canvas.toDataURL();
              link.click();
              showMessage('Spread image saved!');
            }} style={{ backgroundColor: '#E91E63', marginRight: '10px' }}>Save as Image</button>
            <button onClick={saveReading} style={{ backgroundColor: '#9C27B0' }}>Save to Journal</button>
            <button onClick={() => setShowHistory(true)} style={{ backgroundColor: '#FF5722', marginLeft: '10px' }}>View History</button>
          </div>
        </div>
      )}

      {/* Modal for generic messages */}
      {showModal && (
        <div className="modal">
          <div className="modal-content">
            <p>{modalMessage}</p>
            <button onClick={closeModal}>Close</button>
          </div>
        </div>
      )}

      {/* Modal for card details */}
      {showCardDetailModal && cardDetail && (
        <div className="modal">
          <div className="modal-content">
            <h3>{cardDetail.name} ({cardDetail.orientation})</h3>
            <p><b>Meaning:</b> {cardDetail.meaning}</p>
            <p><b>Sentiment:</b> {cardDetail.sentiment}</p>
            <p>{cardDetail.contextSentence}</p>
            <button onClick={closeCardDetailModal}>Close</button>
          </div>
        </div>
      )}

      {/* Modal for readings history */}
      {showHistory && (
        <div className="modal">
          <div className="modal-content" style={{ maxWidth: '800px', maxHeight: '80vh' }}>
            <h3>Your Tarot Journal</h3>
            <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {readingsHistory.length === 0 ? (
                <p>No saved readings yet. Complete a reading and save it to start your journal!</p>
              ) : (
                readingsHistory.map((reading, index) => (
                  <div key={reading.id} style={{ 
                    border: '1px solid #ddd', 
                    padding: '15px', 
                    margin: '10px 0', 
                    borderRadius: '8px',
                    backgroundColor: '#f9f9f9'
                  }}>
                    <h4>{reading.pattern?.name || 'Unknown Spread'}</h4>
                    <p><strong>Date:</strong> {reading.timestamp?.toLocaleDateString() || 'Unknown'}</p>
                    {reading.question && (
                      <p><strong>Question:</strong> "{reading.question}"</p>
                    )}
                    <p><strong>Cards:</strong> {reading.cards?.map(c => `${c.name} (${c.orientation})`).join(', ')}</p>
                    {reading.interpretation && (
                      <div style={{ marginTop: '10px' }}>
                        <strong>Interpretation:</strong>
                        <div style={{ 
                          backgroundColor: 'white', 
                          padding: '10px', 
                          borderRadius: '5px', 
                          marginTop: '5px',
                          fontSize: '14px',
                          lineHeight: '1.4'
                        }}>
                          {reading.interpretation.length > 300 
                            ? `${reading.interpretation.substring(0, 300)}...` 
                            : reading.interpretation
                          }
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
            <div style={{ textAlign: 'center', marginTop: '15px' }}>
              <button onClick={() => setShowHistory(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;