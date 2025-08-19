"use client";

import Image from "next/image";
import React from 'react';
import '../globals.css'
import { useState, useEffect} from 'react'


export default function Leaderboards() {
  const [points, setPoints] = useState([])
  const [goals, setGoals] = useState([])
  const [loading, setLoading] = useState(false);
  const [dots, setDots] = useState('')


  useEffect(() => {
    let interval;
    if (loading){
      interval = setInterval(() => {
        setDots(prev =>  (prev < 3 ? prev + '...': ''));
      }, 250);
    } else{
      setDots('');
    }
  }, [loading])



  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [resPoints, resGoals] = await Promise.all([
          fetch('/api/nhl?stat=points'),
          fetch('/api/nhl?stat=goals')
        ]);
        if (!resPoints.ok) throw new Error("Points not found")
        if (!resGoals.ok) throw new Error("Goals not found")

        const [jsonPoints, jsonGoals] = await Promise.all([
          resPoints.json(),
          resGoals.json()
        ]);
        setPoints(jsonPoints.data)
        setGoals(jsonGoals.data)
      } catch (error) {
        console.error("Error fetching:", error);
      } finally {
        setLoading(false)
      }
    };

    fetchData(); // 👈 called when component mounts
  }, []);

    return (
    <div className="flex flex-row">
      <section className="flex flex-col p-4">
        {!loading && (
        <header className="border-b-1 border-stone-400">
          <h1 className="text-2xl font-bold">Skaters</h1>
        </header> )}
        <div className="flex flex-row p-4 gap-6">
        <div> 
        {!loading && (<> <h1 className="text-xl font-bold mb-4">Points</h1></>)}        
        {loading && <p className="text-2xl">Loading{dots}</p>}
          {points?.slice(0, 10).map((player, index) => {
          const teamImage = `${player.team.logos?.[0]?.secureUrl}`;
          return (
              <div className="flex flex-col h-15 w-100 p-2 mb-2 bg-slate-400 hover:bg-blue-500 rounded-2xl">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex justify-center items-center"> 
                  <p className="font-semibold">
                    <span className="mr-4">{index + 1}.</span>
                    {player.player.fullName}

                  </p>
                  <img src={teamImage} alt={`${player.team.fullName} logo`} className="h-10 w-15" />
                  </div>
                  <p className="font-semibold">Points: {player.points}</p>
                  
                </div>
              </div>
          );
          })}
          </div>
          <div> 
          {!loading && (<> <h1 className="text-xl font-bold mb-4">Goals</h1></>)}        
          {/* {loading && <p className="text-2xl">Loading{dots}</p>} */}
          {goals?.slice(0, 10).map((player, index) => {
          const teamImage = `${player.team.logos?.[0]?.secureUrl}`;

          return (
              <div className="flex flex-col h-15 w-100 p-2 mb-2 bg-slate-400 hover:bg-blue-500 rounded-2xl">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex justify-center items-center"> 
                  <p className="font-semibold">
                    <span className="mr-4">{index + 1}.</span>
                    {player.player.fullName}

                  </p>
                  <img src={teamImage} alt={`${player.team.fullName} logo`} className="h-10 w-15" />
                  </div>
                  <p className="font-semibold">Goals: {player.goals}</p>
                  
                </div>
              </div>
          );
          })}
          </div>
          </div>
      </section>
      <section className="flex flex-col p-4">
        {!loading && (
        <header className="border-b-1 border-stone-400">
          <h1 className="text-2xl font-bold">Goalies</h1>
        </header> )}
        <div className="flex flex-row p-4 gap-6">
        <div> 
        {!loading && (<> <h1 className="text-xl font-bold mb-4">Points</h1></>)}        
          {points?.slice(0, 10).map((player, index) => {
          const teamImage = `${player.team.logos?.[0]?.secureUrl}`;
          return (
              <div className="flex flex-col h-15 w-100 p-2 mb-2 bg-slate-400 hover:bg-blue-500 rounded-2xl">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex justify-center items-center"> 
                  <p className="font-semibold">
                    <span className="mr-4">{index + 1}.</span>
                    {player.player.fullName}

                  </p>
                  <img src={teamImage} alt={`${player.team.fullName} logo`} className="h-10 w-15" />
                  </div>
                  <p className="font-semibold">{player.points}</p>
                  
                </div>
              </div>
          );
          })}
          </div>
          <div> 
          {!loading && (<> <h1 className="text-xl font-bold mb-4">Goals</h1></>)}        
          {/* {loading && <p className="text-2xl">Loading{dots}</p>} */}
          {goals?.slice(0, 10).map((player, index) => {
          const teamImage = `${player.team.logos?.[0]?.secureUrl}`;

          return (
              <div className="flex flex-col h-15 w-100 p-2 mb-2 bg-slate-400 hover:bg-blue-500 rounded-2xl">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex justify-center items-center"> 
                  <p className="font-semibold">
                    <span className="mr-4">{index + 1}.</span>
                    {player.player.fullName}

                  </p>
                  <img src={teamImage} alt={`${player.team.fullName} logo`} className="h-10 w-15" />
                  </div>
                  <p className="font-semibold">{player.goals}</p>
                  
                </div>
              </div>
          );
          })}
          </div>
          </div>
      </section>
    </div>
  );
}