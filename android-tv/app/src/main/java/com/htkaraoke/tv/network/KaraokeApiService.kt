package com.htkaraoke.tv.network

import com.google.gson.annotations.SerializedName
import retrofit2.http.GET
import retrofit2.http.Path
import retrofit2.http.Query

data class HealthResponse(
    @SerializedName("ok") val ok: Boolean = false,
    @SerializedName("rooms") val rooms: Int = 0
)

data class YouTubeSongDto(
    @SerializedName("videoId") val videoId: String,
    @SerializedName("title") val title: String,
    @SerializedName("channel") val channel: String = "",
    @SerializedName("duration") val duration: String = "",
    @SerializedName("thumbnail") val thumbnail: String = ""
)

data class SongListResponse(
    @SerializedName("items") val items: List<YouTubeSongDto> = emptyList(),
    @SerializedName("category") val category: String? = null,
    @SerializedName("query") val query: String? = null
)

data class RoomStatusResponse(
    @SerializedName("roomCode") val roomCode: String = "",
    @SerializedName("exists") val exists: Boolean = false,
    @SerializedName("active") val active: Boolean = false,
    @SerializedName("tvConnected") val tvConnected: Boolean = false,
    @SerializedName("remoteCount") val remoteCount: Int = 0
)

/**
 * Retrofit service matching HT Karaoke's Express backend endpoints.
 * Powered natively by CronetCallFactory (com.google.net.cronet:cronet-okhttp).
 */
interface KaraokeApiService {
    @GET("api/health")
    suspend fun getHealth(): HealthResponse

    @GET("api/youtube/catalog")
    suspend fun getCatalog(
        @Query("category") category: String = "trending"
    ): SongListResponse

    @GET("api/youtube/search")
    suspend fun searchSongs(
        @Query("q") query: String,
        @Query("karaokeOnly") karaokeOnly: Boolean = true
    ): SongListResponse

    @GET("api/rooms/{code}/status")
    suspend fun getRoomStatus(
        @Path("code") roomCode: String
    ): RoomStatusResponse
}
