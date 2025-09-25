# Overview

The Tarot Card Interpreter is a React-based web application that uses AI to analyze uploaded tarot card images and provide interpretations. The application allows users to upload photos of tarot card spreads, automatically identifies the cards and their orientations, matches them to known tarot spread patterns, and provides detailed interpretations using Google's Generative AI. The system combines computer vision capabilities with extensive tarot knowledge to deliver personalized readings.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React 18 with functional components and hooks
- **Styling**: CSS modules with custom styling for card displays, modals, and responsive layouts
- **State Management**: React's built-in useState for component-level state management
- **UI Pattern**: Multi-step wizard interface (upload → suggestions → spread display)
- **File Handling**: Browser-based file upload with image preview functionality

## Component Structure
- **App.js**: Main application component managing the complete user flow
- **Modal System**: Custom modal components for displaying messages and card details
- **Step-based Navigation**: Three-step process for card analysis and interpretation

## Data Architecture
- **Static Data Storage**: JavaScript modules containing structured tarot card and pattern data
- **Card Data**: Comprehensive tarot card database with meanings, sentiments, and thematic keywords
- **Pattern Matching**: Algorithmic matching system using fuzzy logic to identify spread patterns
- **Data Structure**: Normalized card and pattern objects with consistent schema

## AI Integration Pattern
- **Primary AI Service**: Google Generative AI for card identification and interpretation
- **Fallback Service**: @google/genai as backup AI service
- **Processing Flow**: Image upload → AI analysis → pattern matching → interpretation generation
- **Error Handling**: Graceful fallback between AI services with user feedback

## Pattern Recognition System
- **Fuzzy Matching Algorithm**: Calculates spread match scores based on card count and thematic keyword overlap
- **Scoring System**: Weighted algorithm combining card count matching (70%) and thematic matching (30%)
- **Pattern Database**: Predefined spread patterns including Celtic Cross, Three-Card spreads, Love Triangle, and Career Path layouts

# External Dependencies

## AI Services
- **@google/generative-ai**: Primary AI service for image analysis and text generation
- **@google/genai**: Secondary AI service for redundancy and fallback functionality

## Frontend Framework
- **React**: Core frontend framework (v18.2.0)
- **ReactDOM**: DOM rendering library
- **react-scripts**: Development and build tooling

## Backend Services
- **Firebase**: Cloud platform integration (v10.1.0) - likely for future features like user accounts or data persistence

## Development Tools
- **Testing Libraries**: Jest, React Testing Library for component testing
- **Web Vitals**: Performance monitoring and optimization
- **ESLint**: Code linting with React-specific rules

## Deployment Configuration
- **Port Configuration**: Runs on port 5000 in development
- **Build System**: Create React App build pipeline for production deployment
- **Browser Support**: Modern browser compatibility with progressive enhancement