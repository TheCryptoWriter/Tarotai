import React, { useState } from 'react';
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
      const prompt = "Identify the tarot card(s) in this image, including whether each is upright or reversed. If there are multiple, list them with their orientation (e.g., 'The Fool (Upright)', 'The Magician (Reversed)'). Provide only the card names and orientations, separated by commas if more than one. Do not provide any interpretations or extra text. Be precise with the card names and orientations.";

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
  const handleSelectPattern = (pattern) => {
    setSelectedPattern(pattern);
    setCurrentStep('spread_display');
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
    setCurrentStep('upload');
    closeCardDetailModal();
  };

  return (
    <div className="app-container">
      <h1>Tarot Card Interpreter</h1>

      {/* Step 1: Upload */}
      {currentStep === 'upload' && (
        <div>
          <input type="file" accept="image/*" onChange={handleImageChange} />
          {imagePreviewUrl && <img src={imagePreviewUrl} alt="Preview" style={{ maxWidth: '300px' }} />}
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
          <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
            {identifiedCards.map((card, index) => (
              <div key={index} onClick={() => handleCardClick(card)} style={{ border: '1px solid #ccc', padding: '10px', cursor: 'pointer', width: '150px' }}>
                <h3>{card.name}</h3>
                <p>Orientation: {card.orientation}</p>
                <p>Sentiment: {tarotCardsData[card.name]?.sentiment}</p>
              </div>
            ))}
          </div>
          <button onClick={resetFlow}>New Reading</button>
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
    </div>
  );
}

export default App;