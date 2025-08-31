"use client";

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState } from 'react'
import Leaderboards from "./leaderboards/page";

export default function PlayerSpotlights() {
  const [inputValue, setInputValue] = useState('')
  const [players, setPlayers] = useState('')

  const handleData = async () =>  {
    try{
        const response = await fetch('/api/nhl', {
          methods: 'POST',
          body: JSON.stringify(inputValue),
        }); 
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
      <div className="flex flex-col items-center justify-center">
        <Image src="/hockeybacktest2.png"
        alt="background"
        width={400}
        height={200}/>
        <div className="flex w-full max-w-md ">
          <input 
            type ="text" 
            id="name" 
            className="flex-grow px-4 py-2 border border-gray-300 rounded-l-lg bg-white w-800 focus:outline-none" 
            placeholder="Search for player" 
            value = {inputValue} 
            onChange={(e) => setInputValue(e.target.value)}
          />
          <button type = "button" className ="px-4 py-2 rounded-r-lg border-gray-300 bg-white border border-l-0 hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-1 transition cursor-pointer" onClick={handleData}>
              <Image 
              src="/searchMag.png" 
              alt="Search"
              width={200} 
              height={200} 
              />
          </button>
        </div>
      </div>
    </div>
  );
}
