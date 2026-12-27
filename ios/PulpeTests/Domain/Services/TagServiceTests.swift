import Foundation
@testable import Pulpe
import Testing

@Suite("TagService contract", .serialized)
struct TagServiceTests {
    @Test
    func getAll_callsTagsEndpoint_andDecodesCatalog() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            let json = """
            {
              "success": true,
              "data": [{
                "id": "tag-1",
                "userId": "user-1",
                "name": "Assurance",
                "createdAt": "2026-07-15T18:00:00.000Z",
                "updatedAt": "2026-07-15T19:00:00.000Z"
              }]
            }
            """
            return (
                makeHTTPResponse(for: request, statusCode: 200),
                Data(json.utf8)
            )
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let service = TagService(apiClient: makeInterceptedAPIClient())

        let tags = try await service.getAll()

        #expect(recorder.method == "GET")
        #expect(recorder.path == "/tags")
        let tag = try #require(tags.first)
        #expect(tag.id == "tag-1")
        #expect(tag.userId == "user-1")
        #expect(tag.name == "Assurance")
        #expect(tag.createdAt == Date(timeIntervalSince1970: 1_784_138_400))
        #expect(tag.updatedAt == Date(timeIntervalSince1970: 1_784_142_000))
    }

    @Test
    func getAll_decodesEmptyCatalog() async throws {
        InterceptingURLProtocol.requestHandler = { request in
            (
                makeHTTPResponse(for: request, statusCode: 200),
                Data(#"{"success":true,"data":[]}"#.utf8)
            )
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let service = TagService(apiClient: makeInterceptedAPIClient())

        let tags = try await service.getAll()

        #expect(tags.isEmpty)
    }

    @Test
    func create_postsName_andDecodesCreatedTag() async throws {
        let recorder = RequestRecorder()
        InterceptingURLProtocol.requestHandler = { request in
            recorder.record(request)
            return (
                makeHTTPResponse(for: request, statusCode: 201),
                Data("""
                {
                  "success": true,
                  "data": {
                    "id": "tag-2",
                    "userId": "user-1",
                    "name": "Courses",
                    "createdAt": "2026-07-15T18:00:00.000Z",
                    "updatedAt": "2026-07-15T18:00:00.000Z"
                  }
                }
                """.utf8)
            )
        }
        defer { InterceptingURLProtocol.requestHandler = nil }

        let tag = try await TagService(apiClient: makeInterceptedAPIClient())
            .create(TagCreate(name: "Courses"))

        #expect(recorder.method == "POST")
        #expect(recorder.path == "/tags")
        #expect(recorder.json == ["name": "Courses"])
        #expect(tag.id == "tag-2")
        #expect(tag.name == "Courses")
    }
}
