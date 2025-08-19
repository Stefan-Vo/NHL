"use client";

import Image from "next/image";
import React from 'react';
import './globals.css'
import { useState, useEffect } from 'react'
import Leaderboards from "./leaderboards/page";

export default function SearchBar() {
  const [inputValue, setInputValue] = useState('')
  const [players, setPlayers] = useState([])

  useEffect(() => {
    const fetchData = async () =>  {
        try{
            const response = await fetch('/api/nhl/spotlight')
            const json = await response.json()
            setPlayers(json)
            console.log(json)
        } catch (error) {
            console.error("Error fetching", error)
        }
    };
    fetchData()

    }, [])


  return (
    <div>
      <div className="flex items-center justify-center">
        <div className="flex w-full ">
            {players?.map((player, index) => {
            const teamImage = `${player.headshot}`;
            return (
                <div className="flex flex-col justify-center items-center"> 
                <p className="font-semibold">
                    {player.name.default}

                </p>
                <img src={teamImage} alt={`w`} className="" />
                </div>
                
            );
            })}
        </div>
      </div>
    </div>
  );
}
