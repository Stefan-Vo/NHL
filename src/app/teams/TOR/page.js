'use client'; // if using client-side fetch

import { useEffect, useState } from 'react';

export default function TorontoMapleLeafs(){
    const [team, setTeam] = useState([])

    useEffect(() => {
        const fetchData = async() => {
            try{
                const res = await fetch('/api/nhl/teams?teamName=TOR');
                if (!res.ok) throw new Error("Failed to fetch data");
                const data = await res.json()
                console.log('Sucessful', data)
                setTeam(data)
            } catch (err){
                console.error('Error', err)
            }
        }
        fetchData()
    },[]);


    return(

        <div>Toronto Maple Leafs
            <div className="flex-col items-center justify-center">
            <p className='text-2xl'> Forwards </p>
            <div className="flex flex-wrap w-full justify-center">
                {team.forwards?.map((player, index) => {
                const teamImage = player.headshot;
                return (
                    <div 
                    key={index} 
                    className="flex flex-col justify-center items-center p-5"
                    > 
                    <p className="font-semibold">
                    {player.firstName.default} {player.lastName.default}
                    </p>
                    <img src={teamImage} alt="headshot" className="w-32 h-32 object-cover" />
                    </div>
                );
                })}
            </div>
            <p className='text-2xl'> Defense </p>
            <div className="flex flex-wrap w-full justify-center">
                {team.defensemen?.map((player, index) => {
                const teamImage = player.headshot;
                return (
                    <div 
                    key={index} 
                    className="flex flex-col justify-center items-center p-5"
                    > 
                    <p className="font-semibold">
                    {player.firstName.default} {player.lastName.default}
                    </p>
                    <img src={teamImage} alt="headshot" className="w-32 h-32 object-cover" />
                    </div>
                );
                })}
            </div>
            </div>
        </div>
    )
}