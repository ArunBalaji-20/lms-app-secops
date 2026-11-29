import fs from 'fs';
import swaggerJsdoc from 'swagger-jsdoc';

// In the Docker runner stage only `dist/` exists; locally `src/` is present.
const apis = fs.existsSync('./src/modules')
  ? ['./src/modules/**/*.router.ts', './src/modules/**/*.router.js']
  : ['./dist/modules/**/*.router.js'];

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Presidio Learn API',
      version: '1.0.0',
      description: 'Internal LMS API for Presidio',
    },
    servers: [{ url: 'http://localhost:4000', description: 'Local dev' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Paste a token from `POST /api/auth/dev-login` or `npm run db:seed`',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: { message: { type: 'string' } },
            },
          },
        },
        User: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            email:       { type: 'string', format: 'email' },
            displayName: { type: 'string' },
            avatarUrl:   { type: 'string', nullable: true },
            role:        { type: 'string', enum: ['learner', 'orchestrator', 'manager', 'admin'] },
            isActive:    { type: 'boolean' },
            lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
            createdAt:   { type: 'string', format: 'date-time' },
          },
        },
        Pagination: {
          type: 'object',
          properties: {
            page:       { type: 'integer', example: 1 },
            pageSize:   { type: 'integer', example: 20 },
            total:      { type: 'integer', example: 42 },
            totalPages: { type: 'integer', example: 3 },
          },
        },
        Course: {
          type: 'object',
          properties: {
            id:             { type: 'string', format: 'uuid' },
            trackId:        { type: 'string', format: 'uuid', nullable: true },
            slug:           { type: 'string', example: 'intro-to-kubernetes' },
            title:          { type: 'string' },
            description:    { type: 'string', nullable: true },
            thumbnailKey:  { type: 'string', nullable: true, description: 'S3 object key' },
            difficulty:    { type: 'string', enum: ['beginner', 'intermediate', 'advanced'] },
            estimatedHours: { type: 'number', nullable: true, example: 6.5 },
            isPublished:   { type: 'boolean' },
            createdBy:     { type: 'string', format: 'uuid' },
            createdAt:     { type: 'string', format: 'date-time' },
            updatedAt:     { type: 'string', format: 'date-time' },
            tags:          { type: 'array', items: { type: 'string' }, example: ['kubernetes', 'containers'] },
            creator: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
              },
            },
            _count: {
              type: 'object',
              properties: {
                modules:     { type: 'integer' },
                enrollments: { type: 'integer' },
              },
            },
          },
        },
        CourseDetail: {
          allOf: [
            { $ref: '#/components/schemas/Course' },
            {
              type: 'object',
              properties: {
                modules: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id:          { type: 'string', format: 'uuid' },
                      title:       { type: 'string' },
                      description: { type: 'string', nullable: true },
                      sortOrder:   { type: 'integer' },
                      contentItems: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id:              { type: 'string', format: 'uuid' },
                            title:           { type: 'string' },
                            contentType:     { type: 'string', example: 'youtube_embed' },
                            url:             { type: 'string', nullable: true },
                            durationMinutes: { type: 'integer', nullable: true },
                            sortOrder:       { type: 'integer' },
                            isRequired:      { type: 'boolean' },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
        CourseCreate: {
          type: 'object',
          required: ['title'],
          properties: {
            title:          { type: 'string', example: 'Intro to Kubernetes' },
            slug:           { type: 'string', description: 'kebab-case; derived from title when omitted', example: 'intro-to-kubernetes' },
            description:    { type: 'string' },
            difficulty:    { type: 'string', enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' },
            estimatedHours: { type: 'number', example: 6.5 },
            thumbnailKey:  { type: 'string' },
            isPublished:   { type: 'boolean', default: false },
            trackId:        { type: 'string', format: 'uuid' },
            tags:           { type: 'array', items: { type: 'string' }, example: ['kubernetes', 'containers'] },
          },
        },
        CourseUpdate: {
          type: 'object',
          description: 'All fields optional; at least one required. Nullable fields accept null to clear.',
          properties: {
            title:          { type: 'string' },
            slug:           { type: 'string' },
            description:    { type: 'string', nullable: true },
            difficulty:    { type: 'string', enum: ['beginner', 'intermediate', 'advanced'] },
            estimatedHours: { type: 'number', nullable: true },
            thumbnailKey:  { type: 'string', nullable: true },
            isPublished:   { type: 'boolean' },
            trackId:        { type: 'string', format: 'uuid', nullable: true },
            tags:           { type: 'array', items: { type: 'string' } },
          },
        },
        Contributor: {
          type: 'object',
          properties: {
            id:       { type: 'string', format: 'uuid' },
            courseId: { type: 'string', format: 'uuid' },
            userId:   { type: 'string', format: 'uuid' },
            addedAt:  { type: 'string', format: 'date-time' },
            user: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
                avatarUrl:   { type: 'string', nullable: true },
                role:        { type: 'string', enum: ['learner', 'orchestrator', 'manager', 'admin'] },
              },
            },
          },
        },
        ContributorAdd: {
          type: 'object',
          required: ['userId'],
          properties: {
            userId: { type: 'string', format: 'uuid', description: 'ID of the user to add as contributor' },
          },
        },
        Submission: {
          type: 'object',
          properties: {
            id:            { type: 'string', format: 'uuid' },
            userId:        { type: 'string', format: 'uuid' },
            contentItemId: { type: 'string', format: 'uuid' },
            submissionType: { type: 'string', enum: ['link', 'text', 'gitlab_url', 'file_upload'], description: 'link = any http(s) URL (GitHub/GitLab repo, PDF, Drive…); gitlab_url is legacy' },
            linkUrl:       { type: 'string', format: 'uri', nullable: true, description: 'The submitted link, for link submissions' },
            gitlabUrl:     { type: 'string', format: 'uri', nullable: true },
            s3Key:         { type: 'string', nullable: true },
            fileName:      { type: 'string', nullable: true },
            fileSizeBytes: { type: 'integer', nullable: true },
            textContent:   { type: 'string', nullable: true, description: 'The answer for a text submission' },
            status:        { type: 'string', enum: ['submitted', 'approved', 'rejected'] },
            reviewerId:    { type: 'string', format: 'uuid', nullable: true },
            reviewerNotes: { type: 'string', nullable: true },
            reviewedAt:    { type: 'string', format: 'date-time', nullable: true },
            submittedAt:   { type: 'string', format: 'date-time' },
            updatedAt:     { type: 'string', format: 'date-time' },
            user: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
                avatarUrl:   { type: 'string', nullable: true },
                role:        { type: 'string', enum: ['learner', 'orchestrator', 'manager', 'admin'] },
              },
            },
            contentItem: {
              type: 'object',
              properties: {
                id:                       { type: 'string', format: 'uuid' },
                title:                    { type: 'string' },
                contentType:              { type: 'string' },
                submissionInstructions:   { type: 'string', nullable: true },
                allowedSubmissionTypes:   { type: 'array', items: { type: 'string' }, nullable: true },
                module: {
                  type: 'object',
                  properties: {
                    id:    { type: 'string', format: 'uuid' },
                    title: { type: 'string' },
                    course: {
                      type: 'object',
                      properties: {
                        id:    { type: 'string', format: 'uuid' },
                        title: { type: 'string' },
                        slug:  { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
            reviewer: {
              type: 'object',
              nullable: true,
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
              },
            },
          },
        },
        SubmissionCreate: {
          type: 'object',
          required: ['contentItemId', 'submissionType'],
          properties: {
            contentItemId:  { type: 'string', format: 'uuid' },
            submissionType: { type: 'string', enum: ['link', 'text', 'gitlab_url', 'file_upload'], description: 'link = any http(s) URL (GitHub/GitLab repo, PDF, Drive…); gitlab_url is legacy' },
            linkUrl:        { type: 'string', format: 'uri', description: 'Required when submissionType is link. http(s) only' },
            gitlabUrl:      { type: 'string', format: 'uri', description: 'Required when submissionType is gitlab_url' },
            s3Key:          { type: 'string', description: 'Required when submissionType is file_upload' },
            fileName:       { type: 'string' },
            fileSizeBytes:  { type: 'integer' },
            textContent:    { type: 'string', maxLength: 20000, description: 'Required when submissionType is text' },
          },
        },
        SubmissionReview: {
          type: 'object',
          required: ['status'],
          properties: {
            status:        { type: 'string', enum: ['approved', 'rejected'] },
            reviewerNotes: { type: 'string', maxLength: 5000 },
          },
        },
        SubmissionResubmit: {
          type: 'object',
          required: ['submissionType'],
          properties: {
            submissionType: { type: 'string', enum: ['link', 'text', 'gitlab_url', 'file_upload'], description: 'link = any http(s) URL (GitHub/GitLab repo, PDF, Drive…); gitlab_url is legacy' },
            linkUrl:        { type: 'string', format: 'uri', nullable: true, description: 'Required when submissionType is link. http(s) only' },
            gitlabUrl:      { type: 'string', format: 'uri', nullable: true },
            s3Key:          { type: 'string', nullable: true },
            fileName:       { type: 'string', nullable: true },
            fileSizeBytes:  { type: 'integer', nullable: true },
            textContent:    { type: 'string', maxLength: 20000, nullable: true, description: 'Required when submissionType is text' },
          },
        },
        Batch: {
          type: 'object',
          properties: {
            id:          { type: 'string', format: 'uuid' },
            name:        { type: 'string', example: 'New Hire Onboarding — Jan 2025' },
            description: { type: 'string', nullable: true },
            startDate:   { type: 'string', format: 'date-time', nullable: true },
            endDate:     { type: 'string', format: 'date-time', nullable: true },
            createdBy:   { type: 'string', format: 'uuid' },
            createdAt:   { type: 'string', format: 'date-time' },
            updatedAt:   { type: 'string', format: 'date-time' },
            creator: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
              },
            },
            _count: {
              type: 'object',
              properties: {
                members: { type: 'integer', description: 'Total users in this batch' },
                courses: { type: 'integer', description: 'Total courses assigned to this batch' },
              },
            },
          },
        },
        BatchCreate: {
          type: 'object',
          required: ['name'],
          properties: {
            name:        { type: 'string', maxLength: 200, example: 'New Hire Onboarding — Jan 2025' },
            description: { type: 'string', maxLength: 2000 },
            startDate:   { type: 'string', format: 'date-time', description: 'ISO 8601 datetime. Optional.' },
            endDate:     { type: 'string', format: 'date-time', description: 'ISO 8601 datetime. Optional. After this date, members are shown as overdue if incomplete.' },
          },
        },
        BatchUpdate: {
          type: 'object',
          description: 'All fields optional; at least one required. Pass null to clear startDate/endDate.',
          properties: {
            name:        { type: 'string', maxLength: 200 },
            description: { type: 'string', maxLength: 2000, nullable: true },
            startDate:   { type: 'string', format: 'date-time', nullable: true },
            endDate:     { type: 'string', format: 'date-time', nullable: true },
          },
        },
        BatchMemberItem: {
          type: 'object',
          properties: {
            id:      { type: 'string', format: 'uuid' },
            addedAt: { type: 'string', format: 'date-time' },
            user: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                displayName: { type: 'string' },
                email:       { type: 'string', format: 'email' },
                role:        { type: 'string', enum: ['learner', 'orchestrator', 'manager', 'admin'] },
              },
            },
          },
        },
        BatchCourseItem: {
          type: 'object',
          properties: {
            id:      { type: 'string', format: 'uuid' },
            addedAt: { type: 'string', format: 'date-time' },
            course: {
              type: 'object',
              properties: {
                id:          { type: 'string', format: 'uuid' },
                slug:        { type: 'string' },
                title:       { type: 'string' },
                difficulty:  { type: 'string', enum: ['beginner', 'intermediate', 'advanced'] },
                isPublished: { type: 'boolean' },
              },
            },
          },
        },
        AddMembersRequest: {
          type: 'object',
          required: ['userIds'],
          properties: {
            userIds: {
              type: 'array',
              items: { type: 'string', format: 'uuid' },
              minItems: 1,
              maxItems: 500,
              description: 'IDs of users to add. Already-added users are silently skipped.',
            },
          },
        },
        AddCoursesRequest: {
          type: 'object',
          required: ['courseIds'],
          properties: {
            courseIds: {
              type: 'array',
              items: { type: 'string', format: 'uuid' },
              minItems: 1,
              maxItems: 100,
              description: 'IDs of courses to assign. Already-assigned courses are silently skipped.',
            },
          },
        },
        BatchProgress: {
          type: 'object',
          properties: {
            id:            { type: 'string', format: 'uuid' },
            name:          { type: 'string' },
            startDate:     { type: 'string', format: 'date-time', nullable: true },
            endDate:       { type: 'string', format: 'date-time', nullable: true },
            isOverdue:     { type: 'boolean', description: 'True when endDate has passed' },
            totalMembers:  { type: 'integer' },
            totalCourses:  { type: 'integer' },
            completedCount: { type: 'integer', description: 'Members who have completed all batch courses' },
            overdueCount:  { type: 'integer', description: 'Members who are overdue and have not completed all courses' },
            courses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id:    { type: 'string', format: 'uuid' },
                  slug:  { type: 'string' },
                  title: { type: 'string' },
                },
              },
            },
            members: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  user: {
                    type: 'object',
                    properties: {
                      id:          { type: 'string', format: 'uuid' },
                      displayName: { type: 'string' },
                      email:       { type: 'string', format: 'email' },
                    },
                  },
                  enrolledCount:  { type: 'integer', description: 'Number of batch courses the member is enrolled in' },
                  completedCount: { type: 'integer', description: 'Number of batch courses the member has completed' },
                  totalCourses:   { type: 'integer', description: 'Total courses in this batch' },
                  allCompleted:   { type: 'boolean' },
                  isOverdue:      { type: 'boolean', description: 'True when batch is overdue and member has not completed all courses' },
                },
              },
            },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis,
};

export const swaggerSpec = swaggerJsdoc(options);
