"use client";

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState } from 'react'
import Leaderboards from "./leaderboards/page";

export default function SearchBar() {
  const [inputValue, setInputValue] = useState('')
  const [players, setPlayers] = useState('')

  const handleData = async () =>  {
    try{
        const response = await fetch('/api/nhl'); 
        if(!response.ok){
            throw console.log("Not found")
        }
        const json = await response.json()
        setPlayers(json.data)
        console.log(json)
    } catch (error) {
        console.error("Error fetching", error)
    }
  };


  return (
    <div>
      <div className="flex items-center justify-center bg-gray-50">
        <div className="flex w-full max-w-md">
          <input 
            type ="text" 
            id="name" 
            className="flex-grow px-4 py-2 border border-gray-300 rounded-l-lg" 
            placeholder="Search for player" 
            value = {inputValue} 
            onChange={(e) => setInputValue(e.target.value)}
          />
          <button type = "button" className ="px-4 py-2 bg-blue-600 text-white rounded-r-lg border border-l-0 border-gray-300 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-1 transition" onClick={handleData}> Submit </button>
        </div>
      </div>
    </div>
  );
}
